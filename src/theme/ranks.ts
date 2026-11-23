import type { SymbolViewProps } from 'expo-symbols';

import type { KdaTier } from '@/src/domain/kda';
import { colors } from '@/src/theme/colors';

export type RankLook = {
  bg: string;
  ring: string;
  ink: string;
  icon: SymbolViewProps['name'];
};

/** Sellos de constancia WifeApp: hábitos, no medallas de videojuego. */
export const rankLooks: Record<KdaTier, RankLook> = {
  Hierro: {
    bg: '#F3ECE4',
    ring: '#D9C8B8',
    ink: '#6B5D52',
    icon: { ios: 'flame.fill', android: 'local_fire_department', web: 'local_fire_department' },
  },
  Bronce: {
    bg: colors.primarySoft,
    ring: colors.primary,
    ink: colors.accent,
    icon: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
  },
  Plata: {
    bg: '#F0E8DF',
    ring: '#C4B5A5',
    ink: '#7A6A5C',
    icon: { ios: 'star.fill', android: 'star', web: 'star' },
  },
  Oro: {
    bg: '#FFE8C8',
    ring: '#E8A84A',
    ink: '#A86A12',
    icon: {
      ios: 'trophy.fill',
      android: 'emoji_events',
      web: 'emoji_events',
    },
  },
  Platino: {
    bg: '#F4E7F0',
    ring: '#D4A8C4',
    ink: '#8A5578',
    icon: { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' },
  },
  Diamante: {
    bg: '#FFE8D6',
    ring: colors.primaryMid,
    ink: colors.accent,
    icon: { ios: 'diamond.fill', android: 'diamond', web: 'diamond' },
  },
};

export function getRankLook(tier: KdaTier): RankLook {
  return rankLooks[tier] ?? rankLooks.Hierro;
}
