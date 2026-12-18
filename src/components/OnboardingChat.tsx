import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AvatarFace } from '@/src/components/AvatarFace';
import type { Category, CompanionRole } from '@/src/db/types';
import { getPeriodEnd, getPeriodStart } from '@/src/domain/month';
import { formatMoney, parseAmount } from '@/src/domain/money';
import { colors } from '@/src/theme/colors';
import type { AvatarVariant } from '@/src/theme/companions';

export type OnboardingPlan = {
  monthlyIncome: number;
  dailyBudget: number;
  promptCooldownMinutes: number;
  limits: Record<number, number>;
};

type Phase =
  | 'boot'
  | 'income'
  | 'spendShare'
  | 'spendCustom'
  | 'split'
  | 'adjust'
  | 'daily'
  | 'dailyCustom'
  | 'cadence'
  | 'bye';

type ChatMessage = {
  id: string;
  from: 'them' | 'me';
  text: string;
};

const CADENCE: { minutes: number; label: string; note?: string }[] = [
  { minutes: 0, label: 'Cada vez que abra' },
  { minutes: 30, label: 'Cada 30 min', note: 'La dejo así' },
  { minutes: 120, label: 'Cada 2 horas' },
  { minutes: 1440, label: 'Una vez al día' },
];

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nextId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function periodDays(resetDay: number) {
  const start = getPeriodStart(new Date(), resetDay);
  const end = getPeriodEnd(start, resetDay);
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000));
}

function parseLimit(raw: string): number | null {
  const normalized = raw.replace(',', '.').replace(/[^\d.]/g, '');
  if (!normalized) return null;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
}

function splitSpendable(categories: Category[], spendable: number): Record<number, number> {
  const weights = categories.map((category) => Math.max(category.monthlyLimit, 1));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const amounts = categories.map((category, index) => {
    const raw = (spendable * weights[index]) / totalWeight;
    return Math.round(raw * 100) / 100;
  });
  const drift = Math.round((spendable - amounts.reduce((sum, amount) => sum + amount, 0)) * 100) / 100;
  if (amounts.length > 0) {
    amounts[amounts.length - 1] = Math.max(0, Math.round((amounts[amounts.length - 1] + drift) * 100) / 100);
  }
  return Object.fromEntries(categories.map((category, index) => [category.id, amounts[index]]));
}

type Props = {
  role: CompanionRole;
  variant: AvatarVariant;
  categories: Category[];
  currency: string;
  resetDay: number;
  busy?: boolean;
  onBack: () => void;
  onDone: (plan: OnboardingPlan) => void | Promise<boolean>;
};

export function OnboardingChat({
  role,
  variant,
  categories,
  currency,
  resetDay,
  busy,
  onBack,
  onDone,
}: Props) {
  const calm = role === 'esposa' ? 'tranquila' : 'tranquilo';
  const name = role === 'esposa' ? 'Tu esposa' : 'Tu esposo';
  const days = useMemo(() => periodDays(resetDay), [resetDay]);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typing, setTyping] = useState(false);
  const [phase, setPhase] = useState<Phase>('boot');
  const [draft, setDraft] = useState('');
  const [income, setIncome] = useState(0);
  const [spendable, setSpendable] = useState(0);
  const [limits, setLimits] = useState<Record<number, number>>({});
  const [adjustDrafts, setAdjustDrafts] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pendingDaily = useRef(0);
  const scrollRef = useRef<{ scrollToEnd: (options?: { animated?: boolean }) => void } | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 40);
    return () => clearTimeout(timer);
  }, [messages, typing, phase]);

  const pushMine = (text: string) => {
    setMessages((prev) => [...prev, { id: nextId(), from: 'me', text }]);
  };

  const speak = async (lines: string[], cancelled?: () => boolean) => {
    for (const line of lines) {
      if (cancelled?.() || !alive.current) return;
      setTyping(true);
      await wait(460);
      if (cancelled?.() || !alive.current) return;
      setTyping(false);
      setMessages((prev) => [...prev, { id: nextId(), from: 'them', text: line }]);
      await wait(140);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const stop = () => cancelled || !alive.current;
    (async () => {
      await speak(
        [
          `Hola. Soy ${name.toLowerCase()}, y me quedo contigo en esto del dinero.`,
          'Cuéntame, ¿cuánto te entra al mes? Con eso armo el presupuesto del mes y lo que puedes gastar cada día.',
        ],
        stop
      );
      if (!stop()) setPhase('income');
    })();
    return () => {
      cancelled = true;
    };
    // El saludo solo corre al abrir el chat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const money = (amount: number) => formatMoney(amount, currency);

  const offerSplit = async (nextIncome: number, nextSpendable: number) => {
    const nextLimits = splitSpendable(categories, nextSpendable);
    setIncome(nextIncome);
    setSpendable(nextSpendable);
    setLimits(nextLimits);
    const lines = categories.map(
      (category) => `${category.name}: ${money(nextLimits[category.id] ?? 0)}`
    );
    const over = nextSpendable > nextIncome
      ? ' Es más de lo que entra, pero si así lo quieres, lo dejamos.'
      : '';
    await speak([
      `De ${money(nextIncome)} al mes, dejas ${money(nextSpendable)} para gastar.${over}`,
      lines.length
        ? `Te lo repartí así:\n${lines.join('\n')}`
        : 'Todavía no hay categorías. Seguimos con lo que puedes gastar hoy.',
    ]);
    if (!alive.current) return;
    if (!lines.length) {
      await offerDaily(nextLimits, nextSpendable);
      return;
    }
    setPhase('split');
  };

  const offerDaily = async (nextLimits: Record<number, number>, nextSpendable: number) => {
    const monthTotal = Object.values(nextLimits).reduce((sum, amount) => sum + amount, 0) || nextSpendable;
    const suggested = Math.round((monthTotal / days) * 100) / 100;
    setLimits(nextLimits);
    setSpendable(monthTotal);
    await speak([
      `Con eso, el mes suma ${money(monthTotal)}.`,
      `Al día te propongo ${money(suggested)}. Son ${days} días en este periodo. ¿Lo dejamos así?`,
    ]);
    if (alive.current) {
      setDraft(String(suggested));
      setPhase('daily');
    }
  };

  const submitIncome = async () => {
    const amount = parseAmount(draft);
    if (amount == null) return;
    setDraft('');
    pushMine(money(amount));
    setPhase('boot');
    await speak(['Gracias por contármelo.']);
    setIncome(amount);
    if (alive.current) setPhase('spendShare');
  };

  const chooseShare = async (ratio: number) => {
    const next = Math.round(income * ratio * 100) / 100;
    pushMine(ratio === 1 ? 'Todo lo que entra' : ratio === 0.8 ? 'Un 80%' : 'La mitad');
    setPhase('boot');
    await offerSplit(income, next);
  };

  const submitSpendable = async () => {
    const amount = parseAmount(draft);
    if (amount == null) return;
    setDraft('');
    pushMine(money(amount));
    setPhase('boot');
    await offerSplit(income, amount);
  };

  const acceptSplit = async () => {
    pushMine('Así está bien');
    setPhase('boot');
    await offerDaily(limits, spendable);
  };

  const startAdjust = () => {
    pushMine('Quiero ajustar');
    const drafts: Record<number, string> = {};
    for (const category of categories) {
      drafts[category.id] = String(limits[category.id] ?? 0);
    }
    setAdjustDrafts(drafts);
    setPhase('adjust');
  };

  const submitAdjust = async () => {
    const next: Record<number, number> = {};
    for (const category of categories) {
      const amount = parseLimit(adjustDrafts[category.id] ?? '');
      if (amount == null) {
        setFormError(`Revisa el monto de ${category.name}.`);
        return;
      }
      next[category.id] = amount;
    }
    setFormError(null);
    pushMine('Listo, así quedan');
    setPhase('boot');
    await offerDaily(next, Object.values(next).reduce((sum, amount) => sum + amount, 0));
  };

  const acceptDaily = async () => {
    const suggested = Math.round((spendable / days) * 100) / 100;
    pushMine(money(suggested));
    setPhase('boot');
    await speak([
      'Perfecto. Y otra cosa, con cariño: no quiero escribirte cada vez que abras una app.',
      '¿Cada cuánto te busco? Si no eliges, lo dejo en 30 minutos. Cada app lleva su propio reloj, así que entrar y volver a entrar no me despierta antes de tiempo.',
    ]);
    if (alive.current) setPhase('cadence');
  };

  const submitDaily = async () => {
    const amount = parseAmount(draft);
    if (amount == null) return;
    pendingDaily.current = amount;
    setDraft('');
    pushMine(money(amount));
    setPhase('boot');
    const monthFromDaily = amount * days;
    const note =
      monthFromDaily > spendable * 1.15
        ? 'Eso al día se pasa un poco de lo del mes. Lo guardo igual: tú mandas.'
        : 'Anotado. Ese es tu techo de hoy.';
    await speak([note]);
    setSpendable((current) => current);
    await speak([
      'Y otra cosa, con cariño: no quiero aparecerte a cada rato.',
      '¿Cada cuánto te escribo al abrir una app? Si lo dejas así, son 30 minutos. El tiempo corre aparte en cada aplicación.',
    ]);
    if (alive.current) {
      setPhase('cadence');
      setDraft('');
    }
  };

  const chooseCadence = async (minutes: number, label: string) => {
    pushMine(label);
    setPhase('boot');
    const daily =
      pendingDaily.current > 0
        ? pendingDaily.current
        : Math.round((spendable / days) * 100) / 100;
    const gentle = role === 'esposa' ? 'pesada' : 'pesado';
    const line =
      minutes === 0
        ? 'Está bien, te escribo cada vez que entres. Si luego cansa, lo cambiamos en Ajustes.'
        : minutes === 30
          ? `Dejo los 30 minutos. Me quedo cerca, sin ser ${gentle}.`
          : minutes >= 1440
            ? 'Listo. En cada app te escribo una vez al día, no más.'
            : `Listo. En cada app espero ${label.toLowerCase()} antes de volver a escribirte.`;
    await speak([
      line,
      `Ya quedó tu mes, tu día y yo ${calm}. Ahora sigo con los permisos del teléfono.`,
    ]);
    if (alive.current) setPhase('bye');
    const saved = await onDone({
      monthlyIncome: income,
      dailyBudget: daily,
      promptCooldownMinutes: minutes,
      limits,
    });
    if (saved === false && alive.current) setPhase('cadence');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
        <View style={styles.header}>
          <Pressable onPress={onBack} hitSlop={10}>
            <Text style={styles.back}>Atrás</Text>
          </Pressable>
          <AvatarFace role={role} mood="happy" variant={variant} size={36} />
          <View style={styles.headerText}>
            <Text style={styles.headerName}>{name}</Text>
            <Text style={styles.headerStatus}>{typing ? 'escribiendo…' : 'en línea'}</Text>
          </View>
        </View>

        <ScrollView
          ref={(node) => {
            scrollRef.current = node;
          }}
          style={styles.flex}
          contentContainerStyle={styles.thread}
          keyboardShouldPersistTaps="handled">
          {messages.map((message) => (
            <View
              key={message.id}
              style={[styles.bubble, message.from === 'me' ? styles.mine : styles.theirs]}>
              <Text style={[styles.bubbleText, message.from === 'me' && styles.mineText]}>
                {message.text}
              </Text>
            </View>
          ))}
          {typing ? (
            <View style={[styles.bubble, styles.theirs]}>
              <Text style={styles.typing}>···</Text>
            </View>
          ) : null}
        </ScrollView>

        {phase === 'spendShare' ? (
          <ChipRow>
            <Chip label="Todo lo que entra" onPress={() => chooseShare(1)} />
            <Chip label="Un 80%" onPress={() => chooseShare(0.8)} />
            <Chip label="La mitad" onPress={() => chooseShare(0.5)} />
            <Chip label="Otro monto" onPress={() => setPhase('spendCustom')} />
          </ChipRow>
        ) : null}

        {phase === 'split' ? (
          <ChipRow>
            <Chip label="Así está bien" onPress={acceptSplit} />
            <Chip label="Quiero ajustar" onPress={startAdjust} />
          </ChipRow>
        ) : null}

        {phase === 'daily' ? (
          <ChipRow>
            <Chip label="Así, déjalo" onPress={acceptDaily} />
            <Chip label="Lo cambio" onPress={() => setPhase('dailyCustom')} />
          </ChipRow>
        ) : null}

        {phase === 'cadence' ? (
          <ChipRow>
            {CADENCE.map((option) => (
              <Chip
                key={option.minutes}
                label={option.note ? `${option.label} · ${option.note}` : option.label}
                onPress={() => chooseCadence(option.minutes, option.label)}
              />
            ))}
          </ChipRow>
        ) : null}

        {phase === 'adjust' ? (
          <View style={styles.composer}>
            {categories.map((category) => (
              <View key={category.id} style={styles.adjustRow}>
                <Text style={styles.adjustLabel}>{category.name}</Text>
                <TextInput
                  value={adjustDrafts[category.id] ?? ''}
                  onChangeText={(text) =>
                    setAdjustDrafts((prev) => ({ ...prev, [category.id]: text }))
                  }
                  keyboardType="decimal-pad"
                  style={styles.adjustInput}
                  placeholder="0"
                  placeholderTextColor={colors.inkFaint}
                />
              </View>
            ))}
            {formError ? <Text style={styles.formError}>{formError}</Text> : null}
            <Pressable style={styles.send} onPress={submitAdjust}>
              <Text style={styles.sendText}>Así quedan</Text>
            </Pressable>
          </View>
        ) : null}

        {phase === 'income' || phase === 'spendCustom' || phase === 'dailyCustom' ? (
          <View style={styles.composer}>
            <Text style={styles.ask}>
              {phase === 'income'
                ? 'Tu ingreso del mes'
                : phase === 'spendCustom'
                  ? 'Cuánto dejas para gastar'
                  : 'Cuánto puedes gastar hoy'}
            </Text>
            <View style={styles.inputRow}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.inkFaint}
                style={styles.input}
                autoFocus
              />
              <Pressable
                style={styles.send}
                onPress={
                  phase === 'income' ? submitIncome : phase === 'spendCustom' ? submitSpendable : submitDaily
                }>
                <Text style={styles.sendText}>Enviar</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {phase === 'bye' ? (
          <View style={styles.composer}>
            <Text style={styles.ask}>
              {busy ? 'Guardando lo que me contaste…' : 'Sigo con los permisos del teléfono.'}
            </Text>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ChipRow({ children }: { children: ReactNode }) {
  return <View style={styles.chips}>{children}</View>;
}

function Chip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.chip}>
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  back: {
    fontFamily: 'DMSans_700Bold',
    color: colors.primaryMid,
    fontSize: 14,
  },
  headerText: { flex: 1 },
  headerName: {
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 16,
    color: colors.ink,
  },
  headerStatus: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 12,
    color: colors.success,
  },
  thread: {
    padding: 16,
    paddingBottom: 12,
    gap: 8,
  },
  bubble: {
    maxWidth: '82%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  theirs: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderTopLeftRadius: 4,
  },
  mine: {
    alignSelf: 'flex-end',
    backgroundColor: colors.primary,
    borderTopRightRadius: 4,
  },
  bubbleText: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 15,
    lineHeight: 21,
    color: colors.ink,
  },
  mineText: { color: '#3A2A1F' },
  typing: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 18,
    letterSpacing: 2,
    color: colors.inkMuted,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  chip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 13,
    color: colors.accent,
  },
  composer: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 8,
  },
  ask: {
    fontFamily: 'DMSans_500Medium',
    fontSize: 12,
    color: colors.inkMuted,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: 'DMSans_500Medium',
    fontSize: 16,
    color: colors.ink,
  },
  send: {
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
  },
  sendText: {
    fontFamily: 'DMSans_700Bold',
    color: colors.ink,
  },
  formError: {
    fontFamily: 'DMSans_500Medium',
    color: colors.danger,
    fontSize: 12,
  },
  adjustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  adjustLabel: {
    width: 120,
    fontFamily: 'DMSans_500Medium',
    color: colors.ink,
    fontSize: 13,
  },
  adjustInput: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontFamily: 'DMSans_500Medium',
    color: colors.ink,
  },
});
