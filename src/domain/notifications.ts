import { Platform } from 'react-native';

import type { CategoryBudgetStatus } from '@/src/db/types';
import { formatMoney } from '@/src/domain/money';
import { toastInfo, toastWarning } from '@/src/domain/feedback';

/** Pide el permiso para que el aviso de la pareja quede en la barra del sistema. */
export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const Notifications = await import('expo-notifications');
    const current = await Notifications.getPermissionsAsync();
    if (current.granted || current.status === 'granted') return true;
    const next = await Notifications.requestPermissionsAsync();
    return Boolean(next.granted || next.status === 'granted');
  } catch {
    return false;
  }
}

export async function notifyBudgetThresholds(
  statuses: CategoryBudgetStatus[],
  currency: string,
  previousMap: Record<number, number>
) {
  for (const status of statuses) {
    const previous = previousMap[status.id] ?? 0;
    const prevPct =
      status.monthlyLimit > 0 ? previous / status.monthlyLimit : 0;
    const nextPct =
      status.monthlyLimit > 0 ? status.spent / status.monthlyLimit : 0;

    if (prevPct < 0.8 && nextPct >= 0.8 && nextPct < 1) {
      toastWarning(
        `${status.name}: 80% del presupuesto · ${formatMoney(status.spent, currency)} de ${formatMoney(status.monthlyLimit, currency)}`
      );
    }

    if (prevPct < 1 && nextPct >= 1) {
      toastInfo(
        Platform.OS === 'ios'
          ? `${status.name}: presupuesto agotado. En iPhone no se pueden bloquear otras apps.`
          : `${status.name}: presupuesto agotado. Para gastar más necesitarás el código de emergencia.`
      );
    }
  }
}
