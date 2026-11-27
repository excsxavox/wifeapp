import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { confirmAction, showAlert, toastSuccess } from '@/src/domain/feedback';
import { Stack, useRouter } from 'expo-router';

import { AvatarFace } from '@/src/components/AvatarFace';
import { BudgetBar } from '@/src/components/BudgetBar';
import { Field } from '@/src/components/Field';
import { PrimaryButton } from '@/src/components/PrimaryButton';
import { Screen } from '@/src/components/Screen';
import { useBudget } from '@/src/context/BudgetContext';
import { formatMoney, parseAmount } from '@/src/domain/money';
import {
  companionPhotoUri,
  moodFromRatio,
  worstSpentRatio,
} from '@/src/theme/companions';
import { colors } from '@/src/theme/colors';
import {
  GOAL_ICONS,
  normalizeGoalIcon,
  type GoalIcon,
} from '@/src/theme/goalIcons';

const GOAL_COLORS = ['#3B7050', '#88A2B0', '#BDA65F', '#B594AD', '#9B9F85'];

type GoalTemplate = {
  id: string;
  label: string;
  /** Nombre sugerido; vacío = la usuaria escribe el suyo. */
  name: string;
  /** Icono sugerido; null = conservar el que ya eligió. */
  icon: GoalIcon | null;
  color: string;
  /** Monto sugerido; vacío = no tocar lo que ya escribió. */
  target: string;
};

/** Las primeras 5 se ven siempre; el resto aparece con «Ver más». */
const COLLAPSED_TEMPLATE_COUNT = 5;

const TEMPLATES: GoalTemplate[] = [
  { id: 'viaje', label: 'Viaje', name: 'Mi próximo viaje', icon: '✈️', color: '#3B7050', target: '1000' },
  { id: 'casa', label: 'Casa', name: 'Mi casa', icon: '🏠', color: '#B594AD', target: '5000' },
  { id: 'estudios', label: 'Estudios', name: 'Estudios', icon: '🎓', color: '#88A2B0', target: '800' },
  { id: 'emergencias', label: 'Emergencias', name: 'Fondo de emergencias', icon: '🛟', color: '#BDA65F', target: '500' },
  { id: 'propia', label: 'Personalizada', name: '', icon: null, color: GOAL_COLORS[0], target: '' },
  { id: 'boda', label: 'Boda', name: 'Mi boda', icon: '💍', color: '#B594AD', target: '3000' },
  { id: 'auto', label: 'Auto', name: 'Mi próximo auto', icon: '🚗', color: '#88A2B0', target: '4000' },
  { id: 'tecnologia', label: 'Tecnología', name: 'Equipo nuevo', icon: '💻', color: '#3B7050', target: '900' },
  { id: 'regalo', label: 'Regalo', name: 'Regalo especial', icon: '🎁', color: '#BDA65F', target: '200' },
  { id: 'salud', label: 'Salud', name: 'Salud y bienestar', icon: '💪', color: '#7B9984', target: '400' },
  { id: 'crecer', label: 'Crecer', name: 'Mi fondo para crecer', icon: '🌱', color: '#9B9F85', target: '1000' },
];

const HORIZONS = [
  { id: 'none', label: 'Sin fecha', months: null },
  { id: '3', label: 'En 3 meses', months: 3 },
  { id: '6', label: 'En 6 meses', months: 6 },
  { id: '12', label: 'En 1 año', months: 12 },
] as const;

type Mode = 'list' | 'form';

export default function MetasScreen() {
  const router = useRouter();
  const {
    savingsGoals,
    settings,
    statuses,
    totalBudget,
    totalSpent,
    saveGoal,
    contributeToGoal,
    removeGoal,
  } = useBudget();

  const [mode, setMode] = useState<Mode>(
    savingsGoals.length > 0 ? 'list' : 'form'
  );
  const [templateId, setTemplateId] = useState<string>('viaje');
  const [name, setName] = useState('Mi próximo viaje');
  const [target, setTarget] = useState('1000');
  const [saved, setSaved] = useState('0');
  const [color, setColor] = useState(GOAL_COLORS[0]);
  const [icon, setIcon] = useState(normalizeGoalIcon('✈️'));
  const [horizonId, setHorizonId] = useState<string>('none');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [contribution, setContribution] = useState('');
  const [busy, setBusy] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [iconOpen, setIconOpen] = useState(false);

  const available = Math.max(0, totalBudget - totalSpent);
  const role = settings.companionRole ?? 'esposa';
  const photoUri = companionPhotoUri(settings.avatarSource, settings.avatarPhotoUri);
  const mood = moodFromRatio(worstSpentRatio(statuses));

  const targetAmountPreview = parseAmount(target) ?? 0;
  const savedAmountPreview = Math.max(0, parseAmount(saved) ?? 0);
  const remainingPreview = Math.max(0, targetAmountPreview - savedAmountPreview);
  const percentPreview =
    targetAmountPreview > 0
      ? Math.min(100, (savedAmountPreview / targetAmountPreview) * 100)
      : 0;

  const targetDate = useMemo(() => {
    const horizon = HORIZONS.find((h) => h.id === horizonId);
    if (!horizon?.months) return null;
    const date = new Date();
    date.setMonth(date.getMonth() + horizon.months);
    return date.toISOString().slice(0, 10);
  }, [horizonId]);

  const visibleTemplates = TEMPLATES.slice(0, COLLAPSED_TEMPLATE_COUNT);
  const hiddenTemplates = TEMPLATES.slice(COLLAPSED_TEMPLATE_COUNT);
  const activeHidden = hiddenTemplates.find((t) => t.id === templateId);

  const applyTemplate = (id: string) => {
    const template = TEMPLATES.find((item) => item.id === id);
    if (!template) return;
    setTemplateId(template.id);
    setName(template.name);
    if (template.icon) setIcon(template.icon);
    setColor(template.color);
    if (!editingId && template.target) {
      setTarget(template.target);
      setSaved('0');
    }
  };

  const startNew = () => {
    setEditingId(null);
    setTemplateId('viaje');
    setName('Mi próximo viaje');
    setTarget('1000');
    setSaved('0');
    setColor(GOAL_COLORS[0]);
    setIcon('✈️');
    setHorizonId('none');
    setContribution('');
    setMode('form');
  };

  const loadGoal = (id: number) => {
    const goal = savingsGoals.find((g) => g.id === id);
    if (!goal) return;
    setEditingId(goal.id);
    setName(goal.name);
    setTarget(String(goal.targetAmount));
    setSaved(String(goal.savedAmount));
    setColor(goal.color);
    setIcon(normalizeGoalIcon(goal.icon));
    setContribution('');
    const matched =
      TEMPLATES.find((t) => t.name && t.name === goal.name) ??
      TEMPLATES.find((t) => t.icon && t.icon === goal.icon);
    setTemplateId(matched?.id ?? 'propia');
    setHorizonId('none');
    setMode('form');
  };

  const parseNonNegative = (raw: string) => {
    const normalized = raw.replace(',', '.').replace(/[^\d.]/g, '');
    if (!normalized) return 0;
    const value = Number(normalized);
    if (!Number.isFinite(value) || value < 0) return null;
    return Math.round(value * 100) / 100;
  };

  const submit = async () => {
    const targetAmount = parseAmount(target);
    const savedAmount = parseNonNegative(saved);
    if (!name.trim()) {
      showAlert('Ponle un nombre', 'Ejemplo: Mi próximo viaje');
      return;
    }
    if (targetAmount == null || targetAmount <= 0) {
      showAlert('Monto objetivo', 'Escribe cuánto quieres juntar.');
      return;
    }
    if (savedAmount == null) {
      showAlert('Monto inválido', 'El ahorrado no puede ser negativo.');
      return;
    }
    if (savedAmount > targetAmount) {
      showAlert('Revisa los montos', 'Lo ya ahorrado no puede ser mayor que el objetivo.');
      return;
    }

    setBusy(true);
    try {
      const goal = await saveGoal({
        id: editingId ?? undefined,
        name,
        targetAmount,
        savedAmount,
        color,
        icon: normalizeGoalIcon(icon),
        targetDate,
      });
      setEditingId(goal.id);
      setSaved(String(goal.savedAmount));
      toastSuccess(
        editingId
          ? `Meta actualizada · «${name.trim()}»`
          : `¡Meta creada! · «${name.trim()}»`
      );
      setMode('list');
    } finally {
      setBusy(false);
    }
  };

  const addContribution = async () => {
    if (editingId == null) return;
    const amount = parseAmount(contribution);
    if (amount == null || amount <= 0) {
      showAlert('Monto inválido', 'Escribe cuánto quieres aportar.');
      return;
    }
    setBusy(true);
    try {
      await contributeToGoal(editingId, amount);
      const next = (parseAmount(saved) ?? 0) + amount;
      setSaved(String(next));
      setContribution('');
      showAlert('Aporte registrado', `Sumaste ${formatMoney(amount, settings.currency)}.`);
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = () => {
    if (editingId == null) return;
    confirmAction(
      'Eliminar meta',
      `¿Borrar «${name}»?`,
      'Eliminar',
      async () => {
          await removeGoal(editingId);
          startNew();
          if (savingsGoals.length <= 1) setMode('form');
          else setMode('list');
        }
    );
  };

  if (mode === 'list') {
    return (
      <Screen
        title="Tus metas"
        subtitle="Elige una para editar o crea una nueva."
        showBrand={false}
        right={
          <Pressable style={styles.currencyBadge}>
            <Text style={styles.currencyText}>{settings.currency}</Text>
          </Pressable>
        }>
        {savingsGoals.map((goal) => {
          const percent =
            goal.targetAmount > 0
              ? Math.min(100, (goal.savedAmount / goal.targetAmount) * 100)
              : 0;
          const left = Math.max(0, goal.targetAmount - goal.savedAmount);
          return (
            <Pressable
              key={goal.id}
              style={styles.goalCard}
              onPress={() => loadGoal(goal.id)}>
              <View
                style={[styles.goalIcon, { backgroundColor: `${goal.color}22` }]}>
                <Text style={styles.goalIconText}>{goal.icon || '🎯'}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.goalName}>{goal.name}</Text>
                <Text style={styles.goalMeta}>
                  {formatMoney(goal.savedAmount, settings.currency)} de{' '}
                  {formatMoney(goal.targetAmount, settings.currency)}
                </Text>
                <View style={{ marginTop: 8 }}>
                  <BudgetBar percent={percent} color={goal.color} height={8} />
                </View>
                <Text style={styles.goalRemain}>
                  {left <= 0
                    ? '¡Meta lograda!'
                    : `Te faltan ${formatMoney(left, settings.currency)}`}
                </Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          );
        })}

        <PrimaryButton label="+ Crear meta" onPress={startNew} />
        <PrimaryButton
          label="Volver"
          variant="secondary"
          onPress={() => router.back()}
          style={{ marginTop: 10 }}
        />
      </Screen>
    );
  }

  return (
    <Screen showBrand={false}>
      <Stack.Screen
        options={{ title: editingId ? 'Editar meta' : 'Crear meta' }}
      />

      <View style={styles.questionRow}>
        <AvatarFace role={role} mood={mood} photoUri={photoUri} size={76} />
        <Text style={styles.question}>¿Para qué quieres ahorrar?</Text>
      </View>

      <View style={styles.chips}>
        {visibleTemplates.map((template) => {
          const active = templateId === template.id;
          return (
            <Pressable
              key={template.id}
              onPress={() => applyTemplate(template.id)}
              style={[styles.chip, active && styles.chipActive]}>
              <Text style={styles.chipIcon}>{template.icon ?? '✏️'}</Text>
              <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>
                {template.label}
              </Text>
              {active ? <Text style={styles.chipCheck}>✓</Text> : null}
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => setMoreOpen((value) => !value)}
          style={[styles.chip, activeHidden && styles.chipActive]}>
          {activeHidden ? (
            <Text style={styles.chipIcon}>{activeHidden.icon ?? '✏️'}</Text>
          ) : null}
          <Text
            style={[
              styles.chipLabel,
              activeHidden && styles.chipLabelActive,
            ]}>
            {activeHidden ? activeHidden.label : 'Ver más'}
          </Text>
          <Text
            style={[
              styles.chipMoreIcon,
              activeHidden && styles.chipLabelActive,
            ]}>
            {moreOpen ? '˄' : '⌄'}
          </Text>
        </Pressable>
      </View>

      {moreOpen ? (
        <View style={styles.moreList}>
          {hiddenTemplates.map((template) => {
            const active = templateId === template.id;
            return (
              <Pressable
                key={template.id}
                onPress={() => {
                  applyTemplate(template.id);
                  setMoreOpen(false);
                }}
                style={[styles.moreRow, active && styles.moreRowActive]}>
                <Text style={styles.chipIcon}>{template.icon ?? '✏️'}</Text>
                <Text style={styles.moreLabel}>{template.label}</Text>
                {active ? <Text style={styles.moreCheck}>✓</Text> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <Field
        label="Nombre de la meta"
        value={name}
        onChangeText={setName}
        placeholder="Ej. Boda de Ana, moto nueva, curso de inglés…"
      />

      <View style={styles.amountRow}>
        <View style={styles.amountCol}>
          <Field
            label={`Monto objetivo (${settings.currency})`}
            value={target}
            onChangeText={setTarget}
            keyboardType="decimal-pad"
            placeholder="1000"
          />
        </View>
        <View style={styles.amountCol}>
          <Field
            label="Ya tengo ahorrado"
            value={saved}
            onChangeText={setSaved}
            keyboardType="decimal-pad"
            placeholder="0"
            hint="Puedes empezar desde $0."
          />
        </View>
      </View>

      <Text style={styles.sectionLabel}>Fecha objetivo · Opcional</Text>
      <View style={styles.chips}>
        {HORIZONS.map((horizon) => {
          const active = horizonId === horizon.id;
          return (
            <Pressable
              key={horizon.id}
              onPress={() => setHorizonId(horizon.id)}
              style={[styles.chip, active && styles.chipActive]}>
              <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>
                {horizon.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.sectionLabel}>Icono de la meta</Text>
      <Pressable
        onPress={() => setIconOpen((value) => !value)}
        style={styles.iconSelect}>
        <Text style={styles.chipIcon}>{icon}</Text>
        <Text style={styles.iconSelectLabel}>Cambiar icono</Text>
        <Text style={styles.chipMoreIcon}>{iconOpen ? '˄' : '⌄'}</Text>
      </Pressable>
      {iconOpen ? (
        <View style={styles.iconPanel}>
          {GOAL_ICONS.map((option) => {
            const active = icon === option;
            return (
              <Pressable
                key={option}
                onPress={() => {
                  setIcon(option);
                  setIconOpen(false);
                }}
                style={[styles.iconOption, active && styles.iconChipActive]}>
                <Text style={styles.chipIcon}>{option}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <Text style={styles.sectionLabel}>Color</Text>
      <View style={styles.customizeRow}>
        <View style={[styles.iconPreview, { backgroundColor: `${color}33` }]}>
          <Text style={styles.iconPreviewText}>{icon}</Text>
        </View>
        <View style={styles.colors}>
          {GOAL_COLORS.map((c) => (
            <Pressable
              key={c}
              onPress={() => setColor(c)}
              style={[
                styles.colorDot,
                { backgroundColor: c },
                color === c && styles.colorDotActive,
              ]}>
              {color === c ? <Text style={styles.colorCheck}>✓</Text> : null}
            </Pressable>
          ))}
        </View>
      </View>

      <Text style={styles.previewTitle}>Así se verá tu meta</Text>
      <View style={styles.previewCard}>
        <View style={styles.previewTop}>
          <View style={[styles.goalIcon, { backgroundColor: `${color}22` }]}>
            <Text style={styles.goalIconText}>{icon}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.goalName}>{name.trim() || 'Tu meta'}</Text>
            <Text style={styles.goalMeta}>
              {formatMoney(savedAmountPreview, settings.currency)} de{' '}
              {formatMoney(targetAmountPreview, settings.currency)}
            </Text>
          </View>
          <Text style={styles.previewPct}>{Math.round(percentPreview)}%</Text>
        </View>
        <BudgetBar percent={percentPreview} color={color} height={10} />
        <Text style={styles.goalRemain}>
          {remainingPreview <= 0
            ? '¡Meta lograda!'
            : `Te faltan ${formatMoney(remainingPreview, settings.currency)}`}
        </Text>
      </View>

      <PrimaryButton
        label={
          busy
            ? 'Guardando…'
            : editingId
              ? 'Guardar cambios'
              : 'Crear meta'
        }
        onPress={submit}
        disabled={busy}
      />
      <Text style={styles.footerHint}>Podrás editarla cuando quieras</Text>

      {editingId ? (
        <View style={styles.contributeCard}>
          <Text style={styles.sectionLabel}>Aportar ahora</Text>
          <Text style={styles.contributeHint}>
            Este mes te quedan{' '}
            <Text style={styles.bold}>
              {formatMoney(available, settings.currency)}
            </Text>{' '}
            sin gastar.
          </Text>
          <Field
            label="Monto a aportar"
            value={contribution}
            onChangeText={setContribution}
            keyboardType="decimal-pad"
            placeholder="50"
          />
          {available > 0 ? (
            <PrimaryButton
              label={`Usar ${formatMoney(available, settings.currency)} disponible`}
              variant="subtle"
              onPress={() => setContribution(String(available))}
              style={{ marginBottom: 10 }}
            />
          ) : null}
          <PrimaryButton
            label={busy ? 'Guardando…' : 'Registrar aporte'}
            variant="lime"
            onPress={addContribution}
            disabled={busy}
          />
          <PrimaryButton
            label="Eliminar meta"
            variant="danger"
            onPress={confirmDelete}
            style={{ marginTop: 10 }}
          />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  currencyBadge: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  currencyText: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 11,
    color: colors.ink,
  },
  heroTitle: {
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 26,
    letterSpacing: -0.6,
    color: colors.ink,
  },
  heroSub: {
    marginTop: 4,
    marginBottom: 14,
    fontFamily: 'DMSans_400Regular',
    fontSize: 14,
    color: colors.inkMuted,
  },
  coachBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#E7F0D8',
    borderRadius: 18,
    paddingVertical: 10,
    paddingLeft: 8,
    paddingRight: 14,
    marginBottom: 16,
    minHeight: 84,
  },
  coachAvatar: {
    width: 72,
    height: 72,
  },
  coachText: {
    flex: 1,
    fontFamily: 'DMSans_500Medium',
    fontSize: 13,
    lineHeight: 18,
    color: colors.ink,
  },
  backToList: {
    marginBottom: 10,
  },
  backToListText: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 13,
    color: colors.primaryMid,
  },
  sectionLabel: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 13,
    color: colors.ink,
    marginBottom: 8,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  chipActive: {
    borderColor: colors.primaryMid,
    backgroundColor: colors.primaryMid,
  },
  chipIcon: {
    fontSize: 14,
  },
  chipLabel: {
    fontFamily: 'DMSans_500Medium',
    fontSize: 12,
    color: colors.text,
  },
  chipLabelActive: {
    color: '#FFFFFF',
    fontFamily: 'DMSans_700Bold',
  },
  chipCheck: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 12,
    color: '#FFFFFF',
  },
  chipMoreIcon: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 13,
    color: colors.inkMuted,
    marginTop: -2,
  },
  moreList: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 6,
    marginTop: -8,
    marginBottom: 16,
  },
  moreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  moreRowActive: {
    backgroundColor: colors.primarySoft,
  },
  moreLabel: {
    flex: 1,
    fontFamily: 'DMSans_500Medium',
    fontSize: 13,
    color: colors.ink,
  },
  moreCheck: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 13,
    color: colors.accent,
  },
  questionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 18,
  },
  question: {
    flex: 1,
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.5,
    color: colors.ink,
  },
  amountRow: {
    flexDirection: 'row',
    gap: 10,
  },
  amountCol: {
    flex: 1,
  },
  iconSelect: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgElevated,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  iconSelectLabel: {
    flex: 1,
    fontFamily: 'DMSans_500Medium',
    fontSize: 13,
    color: colors.ink,
  },
  iconPanel: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 8,
    marginBottom: 16,
  },
  iconOption: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  customizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 18,
  },
  iconPreview: {
    width: 54,
    height: 54,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPreviewText: {
    fontSize: 24,
  },
  colors: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  colorDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorDotActive: {
    borderColor: colors.ink,
  },
  colorCheck: {
    color: '#fff',
    fontSize: 12,
    fontFamily: 'DMSans_700Bold',
  },
  iconChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  previewTitle: {
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 10,
  },
  previewCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 14,
    marginBottom: 16,
  },
  previewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  previewPct: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 14,
    color: colors.inkMuted,
  },
  footerHint: {
    marginTop: 8,
    marginBottom: 16,
    textAlign: 'center',
    fontFamily: 'DMSans_400Regular',
    fontSize: 12,
    color: colors.inkMuted,
  },
  contributeCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 14,
    marginBottom: 8,
  },
  contributeHint: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 13,
    color: colors.inkMuted,
    marginBottom: 10,
    lineHeight: 18,
  },
  bold: {
    fontFamily: 'DMSans_700Bold',
    color: colors.ink,
  },
  goalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
  },
  goalIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalIconText: {
    fontSize: 20,
  },
  goalName: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 14,
    color: colors.ink,
  },
  goalMeta: {
    marginTop: 2,
    fontFamily: 'DMSans_400Regular',
    fontSize: 12,
    color: colors.inkMuted,
  },
  goalRemain: {
    marginTop: 8,
    fontFamily: 'DMSans_400Regular',
    fontSize: 12,
    color: '#6F7F5F',
  },
  chevron: {
    fontSize: 22,
    color: '#A3AD97',
  },
});
