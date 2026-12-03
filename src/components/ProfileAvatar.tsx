import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useEffect } from 'react';

import { AvatarFace } from '@/src/components/AvatarFace';
import { useBudget } from '@/src/context/BudgetContext';
import type { CompanionRole } from '@/src/db/types';
import { colors } from '@/src/theme/colors';

type Props = {
  size?: number;
};

/** El perfil del usuario muestra el personaje contrario al compañero/a. */
export function oppositeRole(role: CompanionRole): CompanionRole {
  return role === 'esposa' ? 'esposo' : 'esposa';
}

/** Cabecera de perfil: el personaje opuesto al compañero/a, con el anillo animado. */
export function ProfileAvatar({ size = 42 }: Props) {
  const { settings } = useBudget();
  const userFace = oppositeRole(settings.companionRole ?? 'esposa');

  const pulse = useSharedValue(1);
  const glow = useSharedValue(0.35);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(1.06, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    glow.value = withRepeat(
      withSequence(
        withTiming(0.7, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.35, { duration: 1400, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
  }, [glow, pulse]);

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
    opacity: glow.value,
  }));

  return (
    <View
      pointerEvents="none"
      style={[styles.wrap, { width: size, height: size }]}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ring,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
          },
          ringStyle,
        ]}
      />
      <AvatarFace role={userFace} mood="happy" size={size - 4} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    backgroundColor: colors.lime,
  },
});
