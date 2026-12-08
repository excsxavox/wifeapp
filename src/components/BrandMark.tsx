import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/src/theme/colors';

/** Icono de marca: cuadro café con "wa" en crema, con los colores del tema. */
export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <View
      accessibilityLabel="WifeApp"
      style={[
        styles.mark,
        {
          width: size,
          height: size,
          borderRadius: size * 0.3,
        },
      ]}>
      <Text style={[styles.glyph, { fontSize: size * 0.44 }]}>wa</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: {
    fontFamily: 'Manrope_800ExtraBold',
    color: colors.bg,
    letterSpacing: -0.5,
  },
});
