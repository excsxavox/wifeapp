import { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppTopBar } from '@/src/components/AppTopBar';
import { colors } from '@/src/theme/colors';

type Props = {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  style?: ViewStyle;
  right?: ReactNode;
  showBrand?: boolean;
  brandMinimal?: boolean;
  showHeading?: boolean;
  /** Sin padding horizontal ni safe-area superior (hero a ancho completo). */
  edgeToEdge?: boolean;
  /** Page background (defaults to the app background). */
  background?: string;
};

export function Screen({
  title,
  subtitle,
  children,
  scroll = true,
  refreshing,
  onRefresh,
  style,
  right,
  showBrand = true,
  brandMinimal = false,
  showHeading = true,
  edgeToEdge = false,
  background,
}: Props) {
  const bg = background ? { backgroundColor: background } : null;
  const brand = showBrand ? (
    <View style={styles.brandWrap}>
      <AppTopBar minimal={brandMinimal} showCaption={!brandMinimal} />
    </View>
  ) : null;

  const heading =
    showHeading && title ? (
      <View style={styles.headingRow}>
        <View style={styles.headingText}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
    ) : null;

  const edges = edgeToEdge
    ? (['left', 'right'] as const)
    : (['top', 'left', 'right'] as const);

  const bodyStyle = [
    styles.body,
    edgeToEdge ? styles.bodyEdgeToEdge : null,
    style,
  ];

  const safeStyle = [
    styles.safe,
    edgeToEdge && !background ? styles.safeEdgeToEdge : null,
    bg,
  ];

  // Expo 58 Android es edge-to-edge: sin behavior el teclado tapa los inputs.
  const avoidProps = {
    style: styles.avoid,
    behavior: 'padding' as const,
    keyboardVerticalOffset: Platform.OS === 'ios' ? 8 : 0,
  };

  if (!scroll) {
    return (
      <SafeAreaView style={safeStyle} edges={[...edges]}>
        <KeyboardAvoidingView {...avoidProps}>
          <View style={bodyStyle}>
            {brand}
            {heading}
            {children}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={safeStyle} edges={[...edges]}>
      <KeyboardAvoidingView {...avoidProps}>
        {brand}
        <ScrollView
          style={[styles.scroll, bg]}
          contentContainerStyle={bodyStyle}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={!!refreshing}
                onRefresh={onRefresh}
                tintColor="#3A2A1F"
              />
            ) : undefined
          }>
          {heading}
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  safeEdgeToEdge: {
    backgroundColor: colors.primary,
  },
  avoid: {
    flex: 1,
  },
  scroll: {
    flex: 1,
    width: '100%',
  },
  brandWrap: {
    paddingHorizontal: 20,
    paddingTop: 4,
    zIndex: 10,
  },
  body: {
    width: '100%',
    flexGrow: 1,
    alignItems: 'stretch',
    alignSelf: 'stretch',
    paddingHorizontal: 20,
    paddingBottom: 110,
  },
  bodyEdgeToEdge: {
    paddingHorizontal: 0,
    paddingTop: 0,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 4,
    marginBottom: 22,
    alignSelf: 'stretch',
  },
  headingText: {
    flex: 1,
  },
  title: {
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 28,
    letterSpacing: -1,
    color: colors.ink,
    lineHeight: 34,
  },
  subtitle: {
    marginTop: 7,
    fontFamily: 'DMSans_400Regular',
    fontSize: 13,
    color: colors.inkMuted,
    lineHeight: 18,
  },
});
