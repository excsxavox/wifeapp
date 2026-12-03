import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { Field } from '@/src/components/Field';
import { PrimaryButton } from '@/src/components/PrimaryButton';
import { Screen } from '@/src/components/Screen';
import { useBudget } from '@/src/context/BudgetContext';
import { setSetting } from '@/src/db/queries';
import { confirmAction, showAlert, toastSuccess } from '@/src/domain/feedback';
import { getPeriodEnd, getPeriodStart } from '@/src/domain/month';
import { formatMoney, formatMoneyShort, parseAmount } from '@/src/domain/money';
import { capDailyAllowance, computeMonthPace, spentSince } from '@/src/domain/today';
import { categoryPalette } from '@/src/theme/colors';
import { categoryLook, home, homeFonts } from '@/src/theme/home';

function parseMoneyOrZero(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const normalized = trimmed.replace(',', '.').replace(/[^\d.]/g, '');
  if (!normalized) return null;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
}

export default function PresupuestoScreen() {
  const {
    categories,
    statuses,
    updateLimit,
    addCategory,
    removeCategory,
    settings,
    totalBudget,
    totalSpent,
    expenses,
    reloadSettings,
    refresh,
  } = useBudget();
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [newName, setNewName] = useState('');
  const [newLimit, setNewLimit] = useState('100');
  const [newColor, setNewColor] = useState<string>(categoryPalette[4]);
  const [busy, setBusy] = useState(false);
  const [incomeDraft, setIncomeDraft] = useState('');
  const [dailyDraft, setDailyDraft] = useState('');

  const toggleEditing = () => {
    if (!editing) {
      const next: Record<number, string> = {};
      for (const category of categories) {
        next[category.id] = String(category.monthlyLimit);
      }
      setDrafts(next);
      setIncomeDraft(settings.monthlyIncome ? String(settings.monthlyIncome) : '');
      setDailyDraft(settings.dailyBudget ? String(settings.dailyBudget) : '');
    }
    setEditing((value) => !value);
  };

  const now = new Date();
  const periodStart = getPeriodStart(now, settings.monthlyResetDay);
  const periodEnd = getPeriodEnd(periodStart, settings.monthlyResetDay);
  const pace = computeMonthPace({ totalBudget, totalSpent, periodStart, periodEnd, now });
  const spentToday = spentSince(
    expenses,
    new Date(now.getFullYear(), now.getMonth(), now.getDate())
  );
  const todayLeft = capDailyAllowance(pace, settings.dailyBudget, spentToday);
  const available = totalBudget - totalSpent;
  const spentPercent =
    totalBudget > 0 ? Math.min(100, (totalSpent / totalBudget) * 100) : 0;
  const monthLabel = useMemo(() => {
    const raw = new Date().toLocaleDateString('es-ES', {
      month: 'long',
      year: 'numeric',
    });
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, []);

  const saveAll = async () => {
    const income = parseMoneyOrZero(incomeDraft);
    const daily = parseMoneyOrZero(dailyDraft);
    if (income == null) {
      showAlert('Ingreso inválido', 'Escribe tu ingreso del mes, o 0 si aún no lo tienes.');
      return;
    }
    if (daily == null) {
      showAlert('Día inválido', 'Escribe cuánto puedes gastar hoy, o 0 para calcularlo del mes.');
      return;
    }
    setBusy(true);
    try {
      for (const category of categories) {
        const amount = parseAmount(drafts[category.id] ?? '');
        if (amount == null && drafts[category.id] !== '0') {
          showAlert('Monto inválido', `Revisa el límite de «${category.name}».`);
          return;
        }
        await updateLimit(category.id, amount ?? 0);
      }
      await setSetting('monthlyIncome', String(income));
      await setSetting('dailyBudget', String(daily));
      await reloadSettings();
      await refresh();
      setEditing(false);
      showAlert('Listo', 'Presupuesto actualizado.');
    } finally {
      setBusy(false);
    }
  };

  const createCategory = async () => {
    const amount = parseAmount(newLimit);
    if (!newName.trim()) {
      showAlert('Nombre requerido', 'Ejemplo: Salud, Mascotas, Regalos…');
      return;
    }
    if (amount == null || amount < 0) {
      showAlert('Límite inválido', 'Escribe un monto mensual válido.');
      return;
    }
    setBusy(true);
    try {
      const createdName = newName.trim();
      await addCategory({
        name: createdName,
        monthlyLimit: amount,
        color: newColor,
      });
      setNewName('');
      setNewLimit('100');
      setNewColor(categoryPalette[categories.length % categoryPalette.length]);
      setCreating(false);
      toastSuccess(`Categoría «${createdName}» creada.`);
    } catch (error) {
      showAlert('No se pudo crear', error instanceof Error ? error.message : 'Intenta de nuevo');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = (id: number, name: string) => {
    confirmAction(
      'Eliminar categoría',
      `¿Borrar «${name}»? También se borrarán sus gastos.`,
      'Eliminar',
      async () => {
        try {
          await removeCategory(id);
        } catch (error) {
          showAlert('No se pudo eliminar', error instanceof Error ? error.message : 'Intenta de nuevo');
        }
      }
    );
  };

  return (
    <Screen
      title="Presupuestos"
      brandMinimal
      background={home.bg}
      right={
        <Pressable
          style={styles.editBtn}
          onPress={toggleEditing}
          accessibilityRole="button">
          <Text style={styles.editBtnText}>{editing ? 'Cancelar' : 'Editar'}</Text>
        </Pressable>
      }>
      <View style={styles.periodPill}>
        <Text style={styles.periodChevron}>‹</Text>
        <Text style={styles.periodText}>{monthLabel}</Text>
        <Text style={styles.periodChevron}>›</Text>
      </View>

      <View style={styles.summary}>
        <View style={styles.summaryTop}>
          <View style={styles.summaryCol}>
            <Text style={styles.summaryLabel}>Presupuesto mensual</Text>
            <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
              {formatMoney(totalBudget, settings.currency)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCol}>
            <Text style={styles.summaryLabel}>Te quedan</Text>
            <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
              {formatMoney(Math.max(available, 0), settings.currency)}
            </Text>
          </View>
        </View>
        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              {
                width: `${Math.round(spentPercent)}%`,
                backgroundColor: spentPercent >= 100 ? home.bad : home.orange,
              },
            ]}
          />
        </View>
        <Text style={styles.summaryFoot}>
          Gastado {formatMoneyShort(totalSpent, settings.currency)} de{' '}
          {formatMoneyShort(totalBudget, settings.currency)}
        </Text>
        {editing ? (
          <View style={styles.planEdit}>
            <Text style={styles.summaryLabel}>Ingreso del mes</Text>
            <TextInput
              value={incomeDraft}
              onChangeText={setIncomeDraft}
              keyboardType="decimal-pad"
              style={styles.planInput}
              placeholder="0"
              placeholderTextColor={home.muted}
            />
            <Text style={styles.summaryLabel}>Tope de hoy</Text>
            <TextInput
              value={dailyDraft}
              onChangeText={setDailyDraft}
              keyboardType="decimal-pad"
              style={styles.planInput}
              placeholder="0 = calcular del mes"
              placeholderTextColor={home.muted}
            />
          </View>
        ) : (
          <Text style={styles.summaryFoot}>
            Entran {formatMoneyShort(settings.monthlyIncome, settings.currency)} al mes
            {' · '}hoy te quedan {formatMoneyShort(todayLeft, settings.currency)}
          </Text>
        )}
      </View>

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>Por categoría</Text>
        <Pressable onPress={() => setCreating((open) => !open)} hitSlop={10}>
          <Text style={styles.addLink}>{creating ? 'Cancelar' : '+ Nueva'}</Text>
        </Pressable>
      </View>

      {creating ? (
        <View style={styles.createCard}>
          <Text style={styles.createTitle}>Nueva categoría</Text>
          <Field
            label="Nombre"
            value={newName}
            onChangeText={setNewName}
            placeholder="Salud, Mascotas, Regalos…"
          />
          <Field
            label={`Límite mensual (${settings.currency})`}
            value={newLimit}
            onChangeText={setNewLimit}
            keyboardType="decimal-pad"
            placeholder="100"
          />
          <Text style={styles.colorLabel}>Color</Text>
          <View style={styles.colors}>
            {categoryPalette.map((c) => (
              <Pressable
                key={c}
                onPress={() => setNewColor(c)}
                style={[
                  styles.colorDot,
                  { backgroundColor: c },
                  newColor === c && styles.colorDotActive,
                ]}
              />
            ))}
          </View>
          <PrimaryButton
            label={busy ? 'Creando…' : 'Crear categoría'}
            onPress={createCategory}
            disabled={busy}
          />
        </View>
      ) : null}

      <View style={styles.list}>
        {statuses.map((status, index) => {
          const look = categoryLook(status.name, status.id);
          const over = status.overBudget || status.remaining < 0;
          const width = `${Math.min(100, Math.max(0, Math.round(status.percent)))}%` as const;
          const last = index === statuses.length - 1;
          return (
            <View key={status.id} style={[styles.row, !last && styles.rowDivider]}>
              <View style={[styles.icon, { backgroundColor: look.tint }]}>
                <SymbolView name={look.icon} tintColor={look.ink} size={18} />
              </View>

              <View style={styles.main}>
                <View style={styles.line}>
                  <Text style={styles.name} numberOfLines={1}>
                    {status.name}
                  </Text>
                  <View style={styles.lineEnd}>
                    {editing ? null : (
                      <Text style={[styles.percent, over && styles.percentBad]}>
                        {Math.round(status.percent)}%
                      </Text>
                    )}
                    <Pressable
                      onPress={() => confirmDelete(status.id, status.name)}
                      hitSlop={10}
                      style={styles.deleteBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Eliminar ${status.name}`}>
                      <SymbolView
                        name={{ ios: 'trash', android: 'delete', web: 'delete' }}
                        tintColor={home.bad}
                        size={16}
                      />
                    </Pressable>
                  </View>
                </View>

                {editing ? (
                  <View style={styles.editRow}>
                    <Text style={styles.editPrefix}>{settings.currency}</Text>
                    <TextInput
                      value={drafts[status.id] ?? ''}
                      onChangeText={(text) =>
                        setDrafts((prev) => ({ ...prev, [status.id]: text }))
                      }
                      keyboardType="decimal-pad"
                      style={styles.input}
                      placeholder="0"
                      placeholderTextColor={home.muted}
                    />
                  </View>
                ) : (
                  <>
                    <View style={styles.line}>
                      <Text style={styles.amount} numberOfLines={1}>
                        {formatMoneyShort(status.spent, settings.currency)} de{' '}
                        {formatMoneyShort(status.monthlyLimit, settings.currency)}
                      </Text>
                      <Text
                        style={[styles.remain, over && styles.remainBad]}
                        numberOfLines={1}>
                        {over
                          ? `Te pasaste ${formatMoneyShort(Math.abs(status.remaining), settings.currency)}`
                          : `Te quedan ${formatMoneyShort(status.remaining, settings.currency)}`}
                      </Text>
                    </View>
                    <View style={styles.track}>
                      <View
                        style={[
                          styles.fill,
                          { width, backgroundColor: over ? home.bad : look.bar },
                        ]}
                      />
                    </View>
                  </>
                )}
              </View>
            </View>
          );
        })}
      </View>

      {editing ? (
        <PrimaryButton
          label={busy ? 'Guardando…' : 'Guardar presupuesto'}
          onPress={saveAll}
          disabled={busy}
        />
      ) : (
        <PrimaryButton
          label="Ajustar presupuesto"
          variant="secondary"
          onPress={toggleEditing}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  editBtn: {
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: home.line,
    backgroundColor: home.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBtnText: {
    fontFamily: homeFonts.semibold,
    fontSize: 13,
    color: home.ink,
  },
  periodPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: home.surface,
    borderWidth: 1,
    borderColor: home.line,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 12,
  },
  periodChevron: {
    fontFamily: homeFonts.medium,
    fontSize: 14,
    color: home.muted,
  },
  periodText: {
    fontFamily: homeFonts.semibold,
    fontSize: 13,
    color: home.ink,
  },
  summary: {
    backgroundColor: home.orangeSoft,
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 18,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryCol: {
    flex: 1,
    minWidth: 0,
  },
  summaryDivider: {
    width: 1,
    height: 36,
    backgroundColor: '#F2C9A4',
    marginHorizontal: 14,
  },
  summaryLabel: {
    fontFamily: homeFonts.body,
    fontSize: 12,
    color: home.quoteInk,
  },
  summaryValue: {
    marginTop: 2,
    fontFamily: homeFonts.number,
    fontSize: 20,
    color: home.ink,
    letterSpacing: -0.3,
  },
  summaryFoot: {
    marginTop: 10,
    fontFamily: homeFonts.body,
    fontSize: 12,
    color: home.quoteInk,
  },
  planEdit: { marginTop: 12, gap: 6 },
  planInput: {
    borderWidth: 1,
    borderColor: home.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontFamily: homeFonts.body,
    color: home.ink,
    backgroundColor: home.surface,
  },
  sectionHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: homeFonts.heading,
    fontSize: 18,
    color: home.ink,
  },
  addLink: {
    fontFamily: homeFonts.bold,
    fontSize: 13,
    color: home.orangeInk,
  },
  createCard: {
    backgroundColor: home.surface,
    borderWidth: 1,
    borderColor: home.line,
    borderRadius: 20,
    padding: 14,
    marginBottom: 12,
  },
  createTitle: {
    fontFamily: homeFonts.heading,
    fontSize: 16,
    color: home.ink,
    marginBottom: 8,
  },
  colorLabel: {
    fontFamily: homeFonts.semibold,
    fontSize: 12,
    color: home.ink,
    marginBottom: 8,
  },
  colors: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  colorDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorDotActive: {
    borderColor: home.ink,
  },
  list: {
    backgroundColor: home.surface,
    borderWidth: 1,
    borderColor: home.line,
    borderRadius: 20,
    paddingHorizontal: 14,
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: home.line,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  main: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  name: {
    flexShrink: 1,
    fontFamily: homeFonts.semibold,
    fontSize: 14,
    color: home.ink,
  },
  percent: {
    fontFamily: homeFonts.numberBold,
    fontSize: 12,
    color: home.muted,
  },
  percentBad: {
    color: home.bad,
  },
  amount: {
    flexShrink: 1,
    fontFamily: homeFonts.body,
    fontSize: 12,
    color: home.muted,
  },
  remain: {
    fontFamily: homeFonts.semibold,
    fontSize: 12,
    color: home.ink,
  },
  remainBad: {
    color: home.bad,
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: home.track,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
    borderRadius: 3,
  },
  lineEnd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  deleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: home.badSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editPrefix: {
    fontFamily: homeFonts.semibold,
    fontSize: 13,
    color: home.muted,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: home.line,
    backgroundColor: home.bg,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontFamily: homeFonts.body,
    fontSize: 15,
    color: home.ink,
  },
});
