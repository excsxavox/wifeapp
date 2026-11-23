import { Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/src/theme/colors';
import { homeFonts } from '@/src/theme/home';

type Props = {
  label: string;
  color: string;
  selected?: boolean;
  onPress?: () => void;
};

export function CategoryChip({ label, color, selected, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        selected && {
          backgroundColor: colors.primarySoft,
          borderColor: colors.primaryMid,
        },
      ]}>
      <Text
        style={[
          styles.text,
          selected && { color: colors.accent, fontFamily: homeFonts.bold },
        ]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    marginRight: 8,
    marginBottom: 8,
  },
  text: {
    color: colors.text,
    fontFamily: homeFonts.medium,
    fontSize: 12,
  },
});
