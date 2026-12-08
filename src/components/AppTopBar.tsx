import { useState } from 'react';
import { Link } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppMenu } from '@/src/components/AppMenu';
import { ProfileAvatar } from '@/src/components/ProfileAvatar';
import { colors } from '@/src/theme/colors';
import { home } from '@/src/theme/home';

type Props = {
  showCaption?: boolean;
  /** Cabecera del prototipo: solo marca + avatar. */
  minimal?: boolean;
};

export function AppTopBar({ showCaption = true, minimal = false }: Props) {
  const size = minimal ? 42 : 36;
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <View style={[styles.wrap, minimal && styles.wrapMinimal]}>
      <View style={styles.top}>
        <Pressable
          onPress={() => setMenuOpen(true)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Abrir menú"
          style={({ pressed }) => [styles.menuBtn, pressed && styles.menuBtnPressed]}>
          <SymbolView
            name={{ ios: 'line.3.horizontal', android: 'menu', web: 'menu' }}
            tintColor={home.ink}
            size={20}
          />
        </Pressable>
        <View style={styles.right}>
          {!minimal ? (
            <View style={styles.pill}>
              <View style={styles.dot} />
              <Text style={styles.pillText}>Mi espacio</Text>
            </View>
          ) : null}
          <Link href="/perfil" asChild>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Abrir mi perfil"
              hitSlop={16}
              style={({ pressed }) => [
                styles.avatarBtn,
                minimal && styles.avatarBtnLarge,
                pressed && styles.avatarBtnPressed,
              ]}>
              <ProfileAvatar size={size} />
            </Pressable>
          </Link>
        </View>
      </View>
      {showCaption && !minimal ? (
        <Text style={styles.caption}>Tu dinero, con intención.</Text>
      ) : null}
      <AppMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 18,
    zIndex: 20,
    elevation: 20,
  },
  wrapMinimal: {
    marginBottom: 10,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  menuBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: home.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuBtnPressed: {
    opacity: 0.8,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 21,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primaryMid,
  },
  pillText: {
    fontFamily: 'DMSans_500Medium',
    fontSize: 10,
    color: colors.inkMuted,
  },
  avatarBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  avatarBtnLarge: {},
  avatarBtnPressed: {
    opacity: 0.7,
  },
  caption: {
    marginTop: 6,
    marginLeft: 0,
    fontFamily: 'DMSans_400Regular',
    fontSize: 10,
    color: colors.inkMuted,
  },
});
