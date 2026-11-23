import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  alertWarning,
  showAlert,
  toastSuccess,
} from '@/src/domain/feedback';

import { AvatarFace } from '@/src/components/AvatarFace';
import { CategoryChip } from '@/src/components/CategoryChip';
import { Field } from '@/src/components/Field';
import { PrimaryButton } from '@/src/components/PrimaryButton';
import { Screen } from '@/src/components/Screen';
import { useBudget } from '@/src/context/BudgetContext';
import { formatMoney, parseAmount } from '@/src/domain/money';
import { verifyEmergencyPin } from '@/src/domain/pin';
import {
  companionPhotoUri,
  moodFromRatio,
} from '@/src/theme/companions';
import { colors } from '@/src/theme/colors';
import { homeFonts } from '@/src/theme/home';

export default function RegistrarScreen() {
  const { categories, statuses, addExpense, checkWouldExceed, settings } =
    useBudget();
  const [categoryId, setCategoryId] = useState<number | null>(
    categories[0]?.id ?? null
  );
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);

  const selected = categoryId ?? categories[0]?.id ?? null;
  const role = settings.companionRole ?? 'esposa';
  const selectedStatus = statuses.find((s) => s.id === selected);
  const parsedAmount = parseAmount(amount);
  const exceeds =
    selected != null &&
    parsedAmount != null &&
    checkWouldExceed(selected, parsedAmount);

  const projectedRatio =
    selectedStatus && selectedStatus.monthlyLimit > 0
      ? (selectedStatus.spent + (parsedAmount ?? 0)) / selectedStatus.monthlyLimit
      : 0;
  const mood = moodFromRatio(projectedRatio);
  const photoUri = companionPhotoUri(settings.avatarSource, settings.avatarPhotoUri);

  const coachCopy = useMemo(() => {
    if (!selectedStatus) {
      return 'Elige una categoría y cuéntame el gasto.';
    }
    if (exceeds) {
      return `«${selectedStatus.name}» ya no tiene cupo. Si sigues, usa el código de emergencia.`;
    }
    return `Te quedan ${formatMoney(Math.max(selectedStatus.remaining, 0), settings.currency)} en ${selectedStatus.name}.`;
  }, [selectedStatus, exceeds, settings.currency]);

  const submit = async () => {
    const value = parseAmount(amount);
    if (!selected) {
      showAlert('Elige una categoría');
      return;
    }
    if (value == null) {
      showAlert('Monto inválido', 'Escribe cuánto vas a gastar.');
      return;
    }
    if (!reason.trim()) {
      showAlert('Motivo requerido', 'Di para qué es este gasto.');
      return;
    }

    const over = checkWouldExceed(selected, value);
    if (over) {
      if (!settings.emergencyPinSet) {
        showAlert(
          'Presupuesto agotado',
          'Esta categoría ya no tiene presupuesto. Configura un código de emergencia en Ajustes para forzar el gasto.'
        );
        return;
      }
      const ok = await verifyEmergencyPin(pin);
      if (!ok) {
        showAlert(
          'Código incorrecto',
          'Para gastar de más necesitas el código de emergencia.'
        );
        return;
      }
    }

    setBusy(true);
    try {
      await addExpense({
        categoryId: selected,
        amount: value,
        reason,
        source: over ? 'emergency' : 'manual',
      });
      setAmount('');
      setReason('');
      setPin('');
      if (over) {
        alertWarning(
          'Registrado con emergencia',
          'Quedó marcado como emergencia porque superaba el límite.'
        );
      } else {
        toastSuccess('Gasto registrado. Tu presupuesto se actualizó.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      title="Registrar gasto"
      subtitle="Un momento de calma antes de soltar el dinero."
      brandMinimal>
      <View
        style={[
          styles.coachBanner,
          exceeds && styles.coachBannerWarn,
        ]}>
        <AvatarFace role={role} mood={mood} photoUri={photoUri} size={56} />
        <View style={styles.coachCopy}>
          <Text style={styles.coachTitle}>
            {exceeds ? '¿Estás segura/o?' : '¿En qué vamos a gastar?'}
          </Text>
          <Text style={styles.coachBody}>{coachCopy}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Categoría</Text>
        <View style={styles.chips}>
          {categories.map((category) => (
            <CategoryChip
              key={category.id}
              label={category.name}
              color={category.color}
              selected={selected === category.id}
              onPress={() => setCategoryId(category.id)}
            />
          ))}
        </View>

        <Field
          label={`Monto (${settings.currency})`}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />
        <Field
          label="¿Para qué es?"
          value={reason}
          onChangeText={setReason}
          placeholder="Ej. almuerzo, Uber al trabajo…"
        />

        {exceeds ? (
          <View style={styles.warn}>
            <Text style={styles.warnTitle}>Esta categoría ya está gastada</Text>
            <Text style={styles.warnBody}>
              Ingresa el código de emergencia para registrar el gasto de todas
              formas.
            </Text>
            <Field
              label="Código de emergencia"
              value={pin}
              onChangeText={setPin}
              keyboardType="number-pad"
              secureTextEntry
              placeholder="••••"
            />
          </View>
        ) : null}

        <PrimaryButton
          label={busy ? 'Guardando…' : 'Registrar gasto'}
          onPress={submit}
          disabled={busy}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  coachBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: '#F5D4BB',
    borderRadius: 16,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 14,
    marginBottom: 12,
  },
  coachBannerWarn: {
    backgroundColor: colors.warningSoft,
    borderColor: '#E7C9A0',
  },
  coachCopy: {
    flex: 1,
    minWidth: 0,
  },
  coachTitle: {
    fontFamily: homeFonts.heading,
    fontSize: 15,
    lineHeight: 20,
    color: colors.ink,
  },
  coachBody: {
    marginTop: 3,
    fontFamily: homeFonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.accent,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 14,
  },
  label: {
    fontFamily: homeFonts.bold,
    fontSize: 12,
    color: colors.ink,
    marginBottom: 8,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 4,
  },
  warn: {
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: '#E7C9A0',
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  warnTitle: {
    fontFamily: homeFonts.bold,
    color: colors.warning,
    marginBottom: 4,
  },
  warnBody: {
    fontFamily: homeFonts.body,
    color: colors.ink,
    marginBottom: 8,
    lineHeight: 18,
    fontSize: 13,
  },
});
