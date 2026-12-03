import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useRouter } from 'expo-router';

import {
  isAppGateAvailable,
  openAccessibilitySettings,
  openOverlaySettings,
  waitForGatePermissions,
  type GatePermissions,
} from '@/modules/app-gate';
import { Field } from '@/src/components/Field';
import { PrimaryButton } from '@/src/components/PrimaryButton';
import { ProfileAvatar } from '@/src/components/ProfileAvatar';
import { Screen } from '@/src/components/Screen';
import { useBudget } from '@/src/context/BudgetContext';
import { setSetting } from '@/src/db/queries';
import { ensureNotificationPermissions } from '@/src/domain/notifications';
import { clearAuthSession } from '@/src/domain/auth';
import { alertWarning, confirmAction, showAlert, toastSuccess } from '@/src/domain/feedback';
import { setEmergencyPin } from '@/src/domain/pin';
import { colors } from '@/src/theme/colors';

export default function AjustesScreen() {
  const router = useRouter();
  const { settings, reloadSettings, refresh } = useBudget();
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [currency, setCurrency] = useState(settings.currency);
  const [resetDay, setResetDay] = useState(String(settings.monthlyResetDay));
  const [perms, setPerms] = useState<GatePermissions>({
    accessibilityEnabled: false,
    overlayAllowed: false,
  });

  const loadPerms = useCallback(async () => {
    if (!isAppGateAvailable()) return;
    setPerms(await waitForGatePermissions());
  }, []);

  useEffect(() => {
    setCurrency(settings.currency);
    setResetDay(String(settings.monthlyResetDay));
  }, [settings]);

  useEffect(() => {
    loadPerms();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') loadPerms();
    });
    return () => sub.remove();
  }, [loadPerms]);

  const savePin = async () => {
    if (pin !== confirm) {
      showAlert('No coinciden', 'Los códigos deben ser iguales.');
      return;
    }
    try {
      await setEmergencyPin(pin);
      setPin('');
      setConfirm('');
      await reloadSettings();
      showAlert('Código guardado', 'Úsalo cuando una categoría esté agotada.');
    } catch (error) {
      showAlert('Error', error instanceof Error ? error.message : 'No se pudo guardar el código');
    }
  };

  const saveGeneral = async () => {
    const day = Number(resetDay);
    if (!Number.isInteger(day) || day < 1 || day > 28) {
      showAlert('Día inválido', 'Usa un día entre 1 y 28.');
      return;
    }
    await setSetting('monthlyResetDay', String(day));
    await setSetting('currency', currency.trim().toUpperCase() || 'USD');
    await reloadSettings();
    await refresh();
    showAlert('Guardado', 'Ajustes generales actualizados.');
  };

  const signOut = () => {
    confirmAction(
      'Cerrar sesión',
      'Volverás a la pantalla de inicio. Tus datos locales se conservan.',
      'Cerrar sesión',
      async () => {
        await clearAuthSession();
        await reloadSettings();
        router.replace('/login');
      }
    );
  };

  return (
    <Screen
      title="Ajustes"
      subtitle="Código de emergencia, permisos y período."
      showBrand={false}>
      <Link href="/perfil" asChild>
        <Pressable style={styles.profileCard}>
          <ProfileAvatar size={42} />
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Mi perfil</Text>
            <Text style={styles.cardBodyCompact}>
              Avatar animado y compañero/a del portero.
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      </Link>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Código de emergencia</Text>
        <Text style={styles.cardBody}>
          {settings.emergencyPinSet
            ? 'Ya hay un código configurado. Puedes cambiarlo abajo.'
            : 'Aún no hay código. Sin él no podrás gastar de más en categorías agotadas.'}
        </Text>
        <Field
          label="Nuevo código (4-6 dígitos)"
          value={pin}
          onChangeText={setPin}
          keyboardType="number-pad"
          secureTextEntry
          placeholder="••••"
        />
        <Field
          label="Confirmar código"
          value={confirm}
          onChangeText={setConfirm}
          keyboardType="number-pad"
          secureTextEntry
          placeholder="••••"
        />
        <PrimaryButton label="Guardar código" onPress={savePin} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Cada cuánto te escribe</Text>
        <Text style={styles.cardBody}>
          Al abrir una app vigilada espera este tiempo antes de volver a
          aparecer. Cada aplicación lleva su propio reloj.
        </Text>
        <View style={styles.cadenceRow}>
          {(
            [
              { minutes: 0, label: 'Cada vez' },
              { minutes: 30, label: '30 min' },
              { minutes: 120, label: '2 horas' },
              { minutes: 1440, label: 'Una al día' },
            ] as const
          ).map((option) => {
            const active = settings.promptCooldownMinutes === option.minutes;
            return (
              <Pressable
                key={option.minutes}
                onPress={async () => {
                  await setSetting('promptCooldownMinutes', String(option.minutes));
                  await reloadSettings();
                  toastSuccess(
                    option.minutes === 0
                      ? 'Te escribe cada vez que abras una app.'
                      : `Espera ${option.label.toLowerCase()} en cada app.`
                  );
                }}
                style={[styles.cadenceChip, active && styles.cadenceChipActive]}>
                <Text style={[styles.cadenceText, active && styles.cadenceTextActive]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <PrimaryButton
          label="Permitir avisos en la barra"
          variant="ghost"
          onPress={async () => {
            const ok = await ensureNotificationPermissions();
            if (ok) toastSuccess('Los mensajes también quedan arriba, en notificaciones.');
            else alertWarning('Sin permiso', 'Actívalo en los ajustes del teléfono si quieres verlos en la barra.');
          }}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Período y moneda</Text>
        <Field
          label="Día de reinicio mensual"
          value={resetDay}
          onChangeText={setResetDay}
          keyboardType="number-pad"
          hint="Entre 1 y 28"
        />
        <Field
          label="Moneda"
          value={currency}
          onChangeText={setCurrency}
          autoCapitalize="characters"
          placeholder="USD"
        />
        <PrimaryButton label="Guardar" variant="secondary" onPress={saveGeneral} />
      </View>

      {Platform.OS === 'android' ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Portero (obligatorio)</Text>
          <Text style={styles.cardBody}>
            Sin Accesibilidad, WifeApp no puede preguntarte al abrir el banco u
            otras apps. Si el celular dice que no funciona correctamente, entra
            otra vez y vuelve a activarla.
            {'\n\n'}
            1. Accesibilidad:{' '}
            {perms.accessibilityEnabled ? '✓ activa' : '✗ falta activar'}
            {'\n'}
            2. Overlay:{' '}
            {perms.overlayAllowed ? '✓ permitido' : 'recomendado'}
            {'\n\n'}
            Cómo activar Accesibilidad:{'\n'}
            Ajustes del celular → Accesibilidad → WifeApp → Activar
            {'\n\n'}
            Si Android muestra “el servicio no funciona correctamente” o el
            portero se apaga solo, vuelve a activar WifeApp en Accesibilidad.
            Tras actualizar la app también hay que reactivarla.
          </Text>
          <PrimaryButton
            label="1. Activar Accesibilidad"
            onPress={openAccessibilitySettings}
            style={{ marginBottom: 8 }}
          />
          <PrimaryButton
            label="2. Permiso de overlay"
            variant="secondary"
            onPress={openOverlaySettings}
            style={{ marginBottom: 8 }}
          />
          <PrimaryButton
            label="Comprobar permisos"
            variant="ghost"
            onPress={async () => {
              const latest = await waitForGatePermissions();
              setPerms(latest);
              if (latest.accessibilityEnabled) {
                toastSuccess(
                  'Portero listo · ya puedes abrir una app vigilada.'
                );
              } else {
                alertWarning(
                  'Falta Accesibilidad',
                  'Activa WifeApp en Accesibilidad y vuelve a comprobar. Si el sistema la desactivó, actívala otra vez.'
                );
              }
            }}
          />
        </View>
      ) : null}

      <PrimaryButton
        label="Apps vigiladas / clasificar"
        variant="ghost"
        onPress={() => router.push('/apps-vigiladas')}
        style={{ marginBottom: 8 }}
      />
      <PrimaryButton
        label="Cerrar sesión"
        variant="danger"
        onPress={signOut}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
  },
  cardTitle: {
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 6,
  },
  cardBody: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 14,
    color: colors.inkMuted,
    lineHeight: 20,
    marginBottom: 12,
  },
  cardBodyCompact: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 12,
    color: colors.inkMuted,
    lineHeight: 17,
    marginBottom: 0,
  },
  chevron: {
    fontSize: 22,
    color: colors.inkFaint,
  },
  cadenceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  cadenceChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.bg,
  },
  cadenceChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  cadenceText: {
    fontFamily: 'DMSans_500Medium',
    color: colors.ink,
    fontSize: 13,
  },
  cadenceTextActive: {
    fontFamily: 'DMSans_700Bold',
    color: colors.accent,
  },
});
