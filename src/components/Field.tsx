import { ReactNode } from 'react';
import { StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';

import { colors } from '@/src/theme/colors';

type Props = TextInputProps & {
  label: string;
  hint?: string;
  right?: ReactNode;
};

export function Field({ label, hint, right, style, ...rest }: Props) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        <TextInput
          placeholderTextColor={colors.inkFaint}
          style={[styles.input, style]}
          {...rest}
        />
        {right}
      </View>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 14,
  },
  label: {
    fontFamily: 'DMSans_500Medium',
    fontSize: 12,
    fontWeight: '600',
    color: colors.ink,
    marginBottom: 7,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: 'DMSans_400Regular',
    fontSize: 14,
    color: colors.ink,
  },
  hint: {
    marginTop: 6,
    fontFamily: 'DMSans_400Regular',
    fontSize: 10,
    color: colors.inkMuted,
    lineHeight: 15,
  },
});
