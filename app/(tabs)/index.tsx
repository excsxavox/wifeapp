import { useEffect, useMemo, useState } from 'react';
import {
  AppState,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  isAppGateAvailable,
  openAccessibilitySettings,
  waitForGatePermissions,
  type PendingExpense,
} from '@/modules/app-gate';
import { AttentionCard, type AttentionItem } from '@/src/components/home/AttentionCard';
import { CategoryList } from '@/src/components/home/CategoryList';
import { MonthCard } from '@/src/components/home/MonthCard';
import { GoalTile, PorteroRow, RankTile } from '@/src/components/home/ProgressTiles';
import { heroSheetOverlap, TodayHero } from '@/src/components/home/TodayHero';
import { PrimaryButton } from '@/src/components/PrimaryButton';
import { Screen } from '@/src/components/Screen';
import { useBudget } from '@/src/context/BudgetContext';
import type { Category } from '@/src/db/types';
import { computeKdaMetrics } from '@/src/domain/kda';
import { formatMoneyShort } from '@/src/domain/money';
import { getPeriodEnd, getPeriodStart } from '@/src/domain/month';
import { capDailyAllowance, computeMonthPace, spentSince } from '@/src/domain/today';
import { colors } from '@/src/theme/colors';
import { companionPhotoUri, moodFromRatio, worstSpentRatio } from '@/src/theme/companions';
import { categoryLook, home, homeFonts } from '@/src/theme/home';

/** From this width the screen splits into a main column and a side column. */
const WIDE_BREAKPOINT = 900;

export default function ResumenScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE_BREAKPOINT;
  const compact = width < 400;
  const sheetOverlap = heroSheetOverlap(width, wide);
  const sidePad = wide ? 28 : compact ? 16 : 20;
  const {
    ready,
    initError,
    statuses,
    expenses,
    watchedApps,
    pendingExpenses,
    categories,
    primaryGoal,
    totalBudget,
    totalSpent,
    settings,
    rank,
    refresh,
  } = useBudget();
  const [refreshing, setRefreshing] = useState(false);
  const [gateReady, setGateReady] = useState(true);

  const kda = useMemo(
    () => computeKdaMetrics(expenses, statuses, rank),
    [expenses, statuses, rank]
  );

  useEffect(() => {
    // Off Android there is no gate to check and gateReady starts true.
    if (Platform.OS !== 'android' || !isAppGateAvailable()) return;
    let alive = true;
    const check = () =>
      waitForGatePermissions().then((perms) => {
        if (alive) setGateReady(perms.accessibilityEnabled);
      });
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  };

  if (!ready) {
    return (
      <Screen
        title="Tu mes, bajo control"
        brandMinimal
        subtitle={initError ? 'Error al iniciar' : 'Cargando…'}>
        {initError ? (
          <View>
            <Text style={styles.muted}>{initError}</Text>
            <PrimaryButton
              label="Reintentar"
              onPress={() => {
                refresh().catch(() => undefined);
              }}
              style={{ marginTop: 16 }}
            />
          </View>
        ) : (
          <Text style={styles.muted}>Preparando tu presupuesto…</Text>
        )}
      </Screen>
    );
  }

  const now = new Date();
  const periodStart = getPeriodStart(now, settings.monthlyResetDay);
  const periodEnd = getPeriodEnd(periodStart, settings.monthlyResetDay);
  const paceBase = computeMonthPace({ totalBudget, totalSpent, periodStart, periodEnd, now });
  const spentToday = spentSince(
    expenses,
    new Date(now.getFullYear(), now.getMonth(), now.getDate())
  );
  const pace = {
    ...paceBase,
    dailyAllowance: capDailyAllowance(paceBase, settings.dailyBudget, spentToday),
  };

  const role = settings.companionRole ?? 'esposa';
  const photoUri = companionPhotoUri(settings.avatarSource, settings.avatarPhotoUri);
  const mood = moodFromRatio(worstSpentRatio(statuses));
  const watchedCount = watchedApps.filter((a) => a.enabled).length;
  const isAndroid = Platform.OS === 'android';
  const monthAtRisk = pace.state !== 'ok';

  const attention: AttentionItem[] = [];
  if (isAndroid && !gateReady) {
    attention.push({
      key: 'gate-off',
      title: 'Portero apagado',
      meta: 'Falta Accesibilidad en el teléfono',
      cta: 'Activar',
      icon: { ios: 'exclamationmark.shield', android: 'gpp_maybe', web: 'gpp_maybe' },
      tint: home.badSoft,
      ink: home.bad,
      onPress: openAccessibilitySettings,
    });
  } else if (isAndroid && watchedCount === 0) {
    attention.push({
      key: 'gate-empty',
      title: 'Portero sin apps',
      meta: 'Elige qué apps debe cuidar',
      cta: 'Elegir',
      icon: { ios: 'shield', android: 'shield', web: 'shield' },
      tint: home.track,
      ink: home.ink,
      onPress: () => router.push('/apps-vigiladas'),
    });
  }
  for (const item of pendingExpenses) {
    attention.push(
      pendingItem(item, categories, settings.currency, () =>
        router.push({ pathname: '/gate', params: { pendingId: item.id } })
      )
    );
  }

  const pendingCount = pendingExpenses.length;
  const quote =
    pendingCount > 0
      ? role === 'esposa'
        ? `«Amor, ${pendingCount === 1 ? '¿y ese gasto?' : `¿y esos ${pendingCount} gastos?`} No se me olvida.»`
        : `«${pendingCount === 1 ? '¿Y ese gasto?' : `¿Y esos ${pendingCount} gastos?`} No se me olvida.»`
      : '«Sin el portero no puedo acompañarte.»';
  const calmDetail = isAndroid
    ? `Sin gastos pendientes · portero cuidando ${watchedCount} app${watchedCount === 1 ? '' : 's'}`
    : 'Sin gastos pendientes';

  const goRegister = () => router.push('/registrar');
  const goPortero = () => router.push('/apps-vigiladas');
  const goBudget = () => router.push('/presupuesto');
  const goGoals = () => router.push('/metas' as never);
  const goRank = () => router.navigate('/constancia');

  const hero = (
    <TodayHero
      pace={pace}
      currency={settings.currency}
      dateLine={formatDateLine(now)}
      role={role}
      mood={mood}
      photoUri={photoUri}
      alertCount={attention.length}
      onPressBell={attention[0]?.onPress}
      wide={wide}
    />
  );

  const goal = (
    <GoalTile
      goal={primaryGoal}
      currency={settings.currency}
      atRisk={monthAtRisk}
      onPress={goGoals}
    />
  );
  const rankTile = (
    <RankTile
      tier={kda.tier}
      nextTier={kda.nextTier}
      progressMonths={kda.progressMonths}
      monthsNeeded={kda.monthsNeeded}
      atRisk={monthAtRisk}
      onPress={goRank}
    />
  );
  const attentionCard = (
    <AttentionCard items={attention} quote={quote} calmDetail={calmDetail} />
  );

  const monthCard = (
    <MonthCard
      pace={pace}
      totalBudget={totalBudget}
      totalSpent={totalSpent}
      currency={settings.currency}
      onRegister={goRegister}
      onPortero={goPortero}>
      {wide ? (
        <CategoryList
          statuses={statuses}
          currency={settings.currency}
          onSeeAll={goBudget}
          columns
          framed={false}
        />
      ) : null}
    </MonthCard>
  );

  return (
    <Screen
      showBrand={false}
      showHeading={false}
      edgeToEdge
      refreshing={refreshing}
      onRefresh={onRefresh}
      background={home.bg}>
      <LinearGradient
        colors={['#FFC49A', '#FFB27A', '#F0A06A']}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={[
          styles.heroBand,
          {
            paddingTop: Math.max(insets.top, 10) + 4,
            paddingHorizontal: sidePad,
          },
        ]}>
        {hero}
      </LinearGradient>

      <View
        style={[
          styles.sheet,
          {
            marginTop: -sheetOverlap,
            paddingHorizontal: sidePad,
            borderTopLeftRadius: compact ? 24 : 32,
            borderTopRightRadius: compact ? 24 : 32,
          },
        ]}>
        {wide ? (
          <View style={styles.wideWrap}>
            <View style={styles.wideMain}>{monthCard}</View>
            <View style={styles.wideSide}>
              {attentionCard}
              {isAndroid ? (
                <PorteroRow
                  active={gateReady && watchedCount > 0}
                  watchedCount={watchedCount}
                  onPress={goPortero}
                />
              ) : null}
              {goal}
              {rankTile}
            </View>
          </View>
        ) : (
          <View style={styles.stack}>
            {monthCard}
            {attentionCard}
            <CategoryList
              statuses={statuses}
              currency={settings.currency}
              onSeeAll={goBudget}
            />
            <View style={[styles.tiles, compact && styles.tilesStack]}>
              <View style={compact ? styles.tileSlotStack : styles.tileSlot}>{goal}</View>
              <View style={compact ? styles.tileSlotStack : styles.tileSlot}>{rankTile}</View>
            </View>
          </View>
        )}
      </View>
    </Screen>
  );
}

function pendingItem(
  item: PendingExpense,
  categories: Category[],
  currency: string,
  onPress: () => void
): AttentionItem {
  const category = categories.find((c) => c.id === item.categoryId);
  const look = categoryLook(category?.name ?? '', category?.id ?? 0);
  const needsPin = item.status === 'reported' && item.amount != null;
  const title =
    item.amount != null ? `${item.label} · ${formatMoneyShort(item.amount, currency)}` : item.label;
  const meta = [
    timeAgo(item.endedAt || item.startedAt),
    needsPin ? 'pasa el límite, pide código' : item.amount == null ? 'falta el monto' : category?.name,
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    key: item.id,
    title,
    meta,
    cta: 'Confirmar',
    icon: look.icon,
    tint: look.tint,
    ink: look.ink,
    onPress,
  };
}

function timeAgo(at: number): string {
  const minutes = Math.max(1, Math.round((Date.now() - at) / 60000));
  if (minutes < 60) return `Hace ${minutes} min`;
  if (minutes < 60 * 24) return `Hace ${Math.round(minutes / 60)} h`;
  return `Hace ${Math.round(minutes / (60 * 24))} días`;
}

/** "Martes 17 · Noviembre 2026" */
function formatDateLine(date: Date): string {
  const weekday = date.toLocaleDateString('es-ES', { weekday: 'long' });
  const month = date.toLocaleDateString('es-ES', { month: 'long' });
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return `${cap(weekday)} ${date.getDate()} · ${cap(month)} ${date.getFullYear()}`;
}

const styles = StyleSheet.create({
  muted: {
    fontFamily: homeFonts.body,
    color: colors.inkMuted,
  },
  heroBand: {
    width: '100%',
    zIndex: 1,
  },
  sheet: {
    width: '100%',
    flexGrow: 1,
    zIndex: 2,
    backgroundColor: home.bg,
    paddingTop: 14,
    paddingBottom: 8,
  },
  stack: {
    gap: 12,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  tilesStack: {
    flexDirection: 'column',
    flexWrap: 'nowrap',
    alignItems: 'stretch',
  },
  // Two tiles per row when they fit; otherwise each wraps and takes the full width.
  tileSlot: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 150,
    minWidth: 150,
  },
  tileSlotStack: {
    alignSelf: 'stretch',
  },
  wideWrap: {
    width: '100%',
    maxWidth: 1200,
    alignSelf: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 20,
  },
  wideMain: {
    flexGrow: 2,
    flexShrink: 1,
    flexBasis: 420,
    minWidth: 0,
  },
  wideSide: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 280,
    minWidth: 240,
    gap: 14,
    paddingTop: 8,
  },
});
