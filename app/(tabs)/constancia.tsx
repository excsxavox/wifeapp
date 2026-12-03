import { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';

import { AvatarFace } from '@/src/components/AvatarFace';
import { BudgetBar } from '@/src/components/BudgetBar';
import { PrimaryButton } from '@/src/components/PrimaryButton';
import { RankBadge } from '@/src/components/RankBadge';
import { RankLadder } from '@/src/components/RankLadder';
import { Screen } from '@/src/components/Screen';
import { useBudget } from '@/src/context/BudgetContext';
import { GOOD_MONTH_MIN_RATIO, computeKdaMetrics } from '@/src/domain/kda';
import { computeExpenseStreak } from '@/src/domain/streak';
import {
  companionPhotoUri,
  moodFromRatio,
  worstSpentRatio,
} from '@/src/theme/companions';
import { colors } from '@/src/theme/colors';
import { homeFonts } from '@/src/theme/home';

export default function ConstanciaScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const stackStats = width < 360;
  const {
    ready,
    expenses,
    statuses,
    savingsGoals,
    settings,
    rank,
    refresh,
  } = useBudget();
  const [refreshing, setRefreshing] = useState(false);
  const [showLadder, setShowLadder] = useState(false);

  const kda = useMemo(
    () => computeKdaMetrics(expenses, statuses, rank),
    [expenses, statuses, rank]
  );
  const streakDays = useMemo(
    () => computeExpenseStreak(expenses),
    [expenses]
  );
  const goalsDone = useMemo(
    () =>
      savingsGoals.filter((goal) => goal.savedAmount >= goal.targetAmount)
        .length,
    [savingsGoals]
  );

  const role = settings.companionRole ?? 'esposa';
  const photoUri = companionPhotoUri(settings.avatarSource, settings.avatarPhotoUri);
  const mood = moodFromRatio(worstSpentRatio(statuses));
  const rankProgressPercent =
    kda.nextTier && kda.monthsNeeded > 0
      ? Math.min(100, (kda.progressMonths / kda.monthsNeeded) * 100)
      : kda.nextTier
        ? 0
        : 100;

  const recordedToday = expenses.some((e) => {
    const today = new Date();
    const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    return e.createdAt.slice(0, 10) === key;
  });

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  if (!ready) {
    return (
      <Screen
        title="Tu constancia cuenta"
        subtitle="Cargando…"
        brandMinimal>
        <Text style={styles.muted}>Preparando tu racha…</Text>
      </Screen>
    );
  }

  return (
    <Screen
      title="Tu constancia cuenta"
      subtitle="Cada pequeño hábito suma"
      brandMinimal
      refreshing={refreshing}
      onRefresh={onRefresh}>
      <View style={styles.rankCard}>
        <View style={styles.rankHeader}>
          <RankBadge tier={kda.tier} size={60} />
          <View style={styles.rankCopy}>
            <Text style={styles.rankName}>Rango {kda.tier}</Text>
            <Text style={styles.rankHint}>
              {kda.monthQualifies
                ? 'Este mes va bien: al cerrarlo suma constancia.'
                : kda.hasActivity
                  ? `Necesitas ratio ≥ ${GOOD_MONTH_MIN_RATIO.toFixed(1)} este mes.`
                  : 'Empiezas en Hierro. Registra gastos con intención.'}
            </Text>
          </View>
        </View>

        <View style={styles.rankBar}>
          <BudgetBar
            percent={rankProgressPercent}
            color={colors.primary}
            height={8}
          />
        </View>
        <View style={styles.rankMeta}>
          <Text style={styles.rankMetaLeft}>
            {kda.progressMonths} mes{kda.progressMonths === 1 ? '' : 'es'}
          </Text>
          <Text style={styles.rankMetaRight}>
            {kda.nextTier
              ? `${kda.monthsNeeded} para ${kda.nextTier}`
              : 'Nivel máximo'}
          </Text>
        </View>
      </View>

      <View style={styles.streakBanner}>
        <AvatarFace role={role} mood={mood} photoUri={photoUri} size={40} />
        <Text style={styles.streakText}>
          {streakDays > 0
            ? `¡Llevas ${streakDays} día${streakDays === 1 ? '' : 's'} registrando tus gastos!`
            : 'Registra hoy y empieza tu racha.'}
        </Text>
      </View>

      <View style={[styles.statRow, stackStats && styles.statStack]}>
        <View style={[styles.statCard, stackStats && styles.statCardFull]}>
          <Text style={styles.statIcon}>🔥</Text>
          <Text style={styles.statValue}>{streakDays}</Text>
          <Text style={styles.statLabel}>Días de racha</Text>
        </View>
        <View style={[styles.statCard, stackStats && styles.statCardFull]}>
          <Text style={styles.statIcon}>☰</Text>
          <Text style={styles.statValue}>{expenses.length}</Text>
          <Text style={styles.statLabel}>Registros</Text>
        </View>
        <View style={[styles.statCard, stackStats && styles.statCardFull]}>
          <Text style={styles.statIcon}>⚑</Text>
          <Text style={styles.statValue}>{goalsDone}</Text>
          <Text style={styles.statLabel}>Metas cumplidas</Text>
        </View>
      </View>

      <View style={styles.nextCard}>
        <View style={styles.nextTop}>
          <Text style={styles.nextEyebrow}>Tu siguiente paso</Text>
          <View
            style={[
              styles.nextBadge,
              recordedToday && styles.nextBadgeDone,
            ]}>
            <Text
              style={[
                styles.nextBadgeText,
                recordedToday && styles.nextBadgeDoneText,
              ]}>
              {recordedToday ? 'Hecho hoy' : '+1 día de racha'}
            </Text>
          </View>
        </View>
        <Text style={styles.nextTitle}>
          {recordedToday
            ? 'Ya registraste algo hoy. Sigue así.'
            : 'Registra tus gastos de hoy'}
        </Text>
        <PrimaryButton
          label={recordedToday ? 'Ver historial' : 'Registrar gasto'}
          onPress={() =>
            router.navigate(recordedToday ? '/historial' : '/registrar')
          }
        />
      </View>

      <Pressable
        style={styles.howLink}
        onPress={() => setShowLadder((open) => !open)}>
        <View style={styles.howIcon}>
          <Text style={styles.howIconText}>i</Text>
        </View>
        <Text style={styles.howText}>¿Cómo funcionan los rangos?</Text>
        <Text style={styles.chevron}>{showLadder ? '˄' : '›'}</Text>
      </Pressable>

      {showLadder ? (
        <View style={styles.ladderWrap}>
          <RankLadder
            currentTier={kda.tier}
            progressMonths={kda.progressMonths}
          />
          <Pressable onPress={() => router.navigate('/metricas')}>
            <Text style={styles.metricsLink}>Ver métricas KDA del mes →</Text>
          </Pressable>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  muted: {
    fontFamily: homeFonts.body,
    color: colors.inkMuted,
  },
  rankCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
  },
  rankHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  rankCopy: {
    flex: 1,
    minWidth: 0,
  },
  rankName: {
    fontFamily: homeFonts.heading,
    fontSize: 20,
    color: colors.ink,
    letterSpacing: -0.3,
  },
  rankHint: {
    marginTop: 3,
    fontFamily: homeFonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.inkMuted,
  },
  rankBar: {
    marginBottom: 6,
  },
  rankMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  rankMetaLeft: {
    fontFamily: homeFonts.medium,
    fontSize: 12,
    color: colors.ink,
  },
  rankMetaRight: {
    fontFamily: homeFonts.body,
    fontSize: 12,
    color: colors.inkMuted,
  },
  streakBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: '#F5D4BB',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  streakText: {
    flex: 1,
    fontFamily: homeFonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.ink,
  },
  statRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  statStack: {
    flexDirection: 'column',
  },
  statCard: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 96,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  statCardFull: {
    flexBasis: '100%',
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'flex-start',
    gap: 10,
    paddingHorizontal: 12,
  },
  statIcon: {
    fontSize: 15,
    marginBottom: 4,
  },
  statValue: {
    fontFamily: homeFonts.number,
    fontSize: 18,
    color: colors.ink,
  },
  statLabel: {
    marginTop: 2,
    fontFamily: homeFonts.body,
    fontSize: 10,
    color: colors.inkMuted,
    textAlign: 'center',
  },
  nextCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },
  nextTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  nextEyebrow: {
    fontFamily: homeFonts.bold,
    fontSize: 11,
    color: colors.inkMuted,
    letterSpacing: 0.3,
  },
  nextBadge: {
    backgroundColor: colors.primarySoft,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  nextBadgeDone: {
    backgroundColor: colors.limeSoft,
  },
  nextBadgeText: {
    fontFamily: homeFonts.semibold,
    fontSize: 11,
    color: colors.accent,
  },
  nextBadgeDoneText: {
    color: colors.primaryMid,
  },
  nextTitle: {
    fontFamily: homeFonts.heading,
    fontSize: 16,
    color: colors.ink,
    marginBottom: 12,
  },
  howLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  howIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  howIconText: {
    fontFamily: homeFonts.bold,
    fontSize: 12,
    color: colors.accent,
  },
  howText: {
    flex: 1,
    fontFamily: homeFonts.semibold,
    fontSize: 13,
    color: colors.ink,
  },
  chevron: {
    fontFamily: homeFonts.body,
    fontSize: 20,
    color: colors.inkFaint,
  },
  ladderWrap: {
    marginTop: 2,
  },
  metricsLink: {
    marginTop: -4,
    marginBottom: 10,
    fontFamily: homeFonts.semibold,
    fontSize: 13,
    color: colors.accent,
  },
});
