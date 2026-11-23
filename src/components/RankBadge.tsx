import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SymbolView } from 'expo-symbols';

import type { KdaTier } from '@/src/domain/kda';
import { getRankLook } from '@/src/theme/ranks';
import { homeFonts } from '@/src/theme/home';

type Props = {
  tier: KdaTier;
  size?: number;
  style?: StyleProp<ViewStyle>;
  /** Show a tiny initial under the icon on larger badges. */
  showMark?: boolean;
};

/** Soft WifeApp seal for constancy tiers (flame → heart → star → trophy…). */
export function RankBadge({ tier, size = 72, style, showMark }: Props) {
  const look = getRankLook(tier);
  const iconSize = Math.max(16, Math.round(size * 0.42));
  const mark = showMark ?? size >= 48;
  const initial = tier.charAt(0);

  return (
    <View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: size * 0.28,
          backgroundColor: look.bg,
          borderColor: look.ring,
        },
        style,
      ]}
      accessibilityLabel={`Rango ${tier}`}>
      <View
        style={[
          styles.inner,
          {
            width: size * 0.72,
            height: size * 0.72,
            borderRadius: size * 0.22,
            backgroundColor: '#FFFFFFCC',
          },
        ]}>
        <SymbolView name={look.icon} tintColor={look.ink} size={iconSize} />
        {mark ? (
          <Text
            style={[
              styles.mark,
              {
                color: look.ink,
                fontSize: Math.max(9, Math.round(size * 0.14)),
              },
            ]}>
            {initial}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: {
    marginTop: 1,
    fontFamily: homeFonts.bold,
    letterSpacing: 0.4,
  },
});
