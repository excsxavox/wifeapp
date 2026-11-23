import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { CompanionPeek } from '@/src/components/home/CompanionPeek';
import type { CompanionRole } from '@/src/db/types';
import { moneyParts } from '@/src/domain/money';
import type { MonthPace } from '@/src/domain/today';
import type { CompanionMood } from '@/src/theme/companions';
import { home, homeFonts } from '@/src/theme/home';

type Props = {
  pace: MonthPace;
  currency: string;
  dateLine: string;
  role: CompanionRole;
  mood: CompanionMood;
  photoUri?: string | null;
  alertCount: number;
  onPressBell?: () => void;
  wide: boolean;
};

type HeroScale = {
  companion: number;
  amount: number;
  amountLine: number;
  cents: number;
  copyPadRight: number;
  copyPadBottom: number;
  peek: number;
  showBubble: boolean;
};

function heroScale(width: number, wide: boolean): HeroScale {
  if (wide) {
    return {
      companion: 148,
      amount: 52,
      amountLine: 58,
      cents: 28,
      copyPadRight: 168,
      copyPadBottom: 22,
      peek: 12,
      showBubble: true,
    };
  }
  if (width < 360) {
    return {
      companion: 84,
      amount: 32,
      amountLine: 36,
      cents: 18,
      copyPadRight: 88,
      copyPadBottom: 24,
      peek: 8,
      showBubble: false,
    };
  }
  if (width < 400) {
    return {
      companion: 100,
      amount: 36,
      amountLine: 40,
      cents: 20,
      copyPadRight: 108,
      copyPadBottom: 26,
      peek: 10,
      showBubble: false,
    };
  }
  return {
    companion: 118,
    amount: 40,
    amountLine: 46,
    cents: 22,
    copyPadRight: 124,
    copyPadBottom: 28,
    peek: 10,
    showBubble: false,
  };
}

/** Greeting and today's allowance on the orange hero; companion peeks onto the sheet. */
export function TodayHero({
  pace,
  currency,
  dateLine,
  role,
  mood,
  photoUri,
  alertCount,
  onPressBell,
  wide,
}: Props) {
  const { width } = useWindowDimensions();
  const scale = heroScale(width, wide);
  const money = moneyParts(pace.dailyAllowance, currency);
  const noMargin = pace.available <= 0;

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <View style={styles.topCopy}>
          <Text style={styles.date} numberOfLines={1}>
            {dateLine}
          </Text>
          <Text style={styles.hello}>Hola, amor</Text>
        </View>
        <Pressable
          onPress={onPressBell}
          style={styles.bell}
          accessibilityRole="button"
          accessibilityLabel={
            alertCount > 0 ? `Avisos, ${alertCount} sin resolver` : 'Avisos'
          }>
          <SymbolView
            name={{ ios: 'bell', android: 'notifications_none', web: 'notifications_none' }}
            tintColor={home.ink}
            size={20}
          />
          {alertCount > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{alertCount > 9 ? '9+' : alertCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      <View style={styles.body}>
        <View
          style={[
            styles.copy,
            {
              paddingRight: scale.copyPadRight,
              paddingBottom: scale.copyPadBottom,
            },
          ]}>
          <Text style={styles.label}>
            {noMargin ? 'Hoy no queda margen' : 'Hoy puedes gastar'}
          </Text>
          <Text
            style={[
              styles.amount,
              {
                fontSize: scale.amount,
                lineHeight: scale.amountLine,
              },
            ]}
            adjustsFontSizeToFit
            numberOfLines={1}
            minimumFontScale={0.7}>
            {money.symbol}
            {money.whole}
            <Text style={[styles.cents, { fontSize: scale.cents }]}>,{money.cents}</Text>
          </Text>
          <Text style={styles.hint}>
            {noMargin
              ? 'El presupuesto del mes ya se usó'
              : pace.state === 'fast'
                ? `para no pasarte en ${daysText(pace.daysLeft)}`
                : `y seguir dentro del plan ${daysText(pace.daysLeft)}`}
          </Text>
        </View>

        <View
          pointerEvents="none"
          style={[
            styles.companion,
            {
              width: scale.companion,
              bottom: -scale.peek,
            },
          ]}>
          {scale.showBubble ? (
            <View style={styles.bubble}>
              <Text style={styles.bubbleText}>{bubbleLine(mood)}</Text>
            </View>
          ) : null}
          <CompanionPeek
            role={role}
            mood={mood}
            photoUri={photoUri}
            size={scale.companion}
          />
        </View>
      </View>
    </View>
  );
}

/** How much the white sheet should tuck under the companion (px). */
export function heroSheetOverlap(width: number, wide: boolean): number {
  return heroScale(width, wide).peek;
}

function daysText(days: number): string {
  return days === 1 ? 'hoy, el último día' : `los próximos ${days} días`;
}

function bubbleLine(mood: CompanionMood): string {
  switch (mood) {
    case 'uneasy':
      return 'Vamos bien, pero ojo con el ritmo.';
    case 'annoyed':
      return 'Amor, bajemos un poquito el ritmo.';
    case 'angry':
      return 'Ya casi no queda margen. Pensémoslo.';
    case 'furious':
      return 'Nos pasamos. Hablemos de esto.';
    default:
      return 'Vamos bien, amor. Sigue así.';
  }
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 0,
  },
  topCopy: {
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },
  date: {
    fontFamily: homeFonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(58, 42, 31, 0.72)',
    marginBottom: 2,
  },
  hello: {
    fontFamily: homeFonts.heading,
    fontSize: 17,
    lineHeight: 22,
    color: home.ink,
  },
  bell: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.55)',
    backgroundColor: 'rgba(255,255,255,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: home.bad,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: homeFonts.bold,
    fontSize: 10,
    color: '#FFFFFF',
  },
  body: {
    position: 'relative',
    width: '100%',
    marginTop: 10,
    minHeight: 108,
  },
  copy: {
    width: '100%',
    zIndex: 1,
  },
  label: {
    fontFamily: homeFonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(58, 42, 31, 0.78)',
    marginBottom: 2,
  },
  amount: {
    fontFamily: homeFonts.number,
    letterSpacing: -1.2,
    color: home.ink,
    marginBottom: 4,
  },
  cents: {
    fontFamily: homeFonts.numberBold,
    letterSpacing: -0.4,
  },
  hint: {
    fontFamily: homeFonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(58, 42, 31, 0.72)',
  },
  companion: {
    position: 'absolute',
    right: 0,
    zIndex: 2,
    alignItems: 'flex-end',
  },
  bubble: {
    marginBottom: 12,
    maxWidth: 190,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    borderRadius: 16,
    borderBottomRightRadius: 4,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  bubbleText: {
    fontFamily: homeFonts.semibold,
    fontSize: 14,
    lineHeight: 19,
    color: home.ink,
  },
});
