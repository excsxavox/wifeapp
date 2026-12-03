import { type Href, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/src/theme/colors';
import { home, homeFonts, type SymbolName } from '@/src/theme/home';

type Item = { href: Href; title: string; icon: SymbolName };
type Group = { title: string; items: Item[] };

const GROUPS: Group[] = [
  {
    title: 'General',
    items: [
      {
        href: '/' as Href,
        title: 'Inicio',
        icon: { ios: 'house.fill', android: 'home', web: 'home' },
      },
      {
        href: '/registrar' as Href,
        title: 'Registrar gasto',
        icon: { ios: 'plus', android: 'add', web: 'add' },
      },
      {
        href: '/presupuesto' as Href,
        title: 'Presupuesto',
        icon: {
          ios: 'creditcard.fill',
          android: 'account_balance_wallet',
          web: 'account_balance_wallet',
        },
      },
      {
        href: '/historial' as Href,
        title: 'Historial',
        icon: { ios: 'list.bullet', android: 'receipt_long', web: 'receipt_long' },
      },
    ],
  },
  {
    title: 'Tu progreso',
    items: [
      {
        href: '/constancia' as Href,
        title: 'Constancia y rangos',
        icon: {
          ios: 'flame.fill',
          android: 'local_fire_department',
          web: 'local_fire_department',
        },
      },
      {
        href: '/metas' as Href,
        title: 'Metas de ahorro',
        icon: { ios: 'flag.fill', android: 'flag', web: 'flag' },
      },
      {
        href: '/metricas' as Href,
        title: 'Métricas KDA',
        icon: { ios: 'chart.bar.fill', android: 'bar_chart', web: 'bar_chart' },
      },
    ],
  },
  {
    title: 'Cuenta',
    items: [
      {
        href: '/apps-vigiladas' as Href,
        title: 'Apps vigiladas',
        icon: { ios: 'shield.fill', android: 'shield', web: 'shield' },
      },
      {
        href: '/companero' as Href,
        title: 'Compañero/a',
        icon: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
      },
      {
        href: '/perfil' as Href,
        title: 'Mi perfil',
        icon: { ios: 'person.fill', android: 'person', web: 'person' },
      },
      {
        href: '/ajustes' as Href,
        title: 'Ajustes',
        icon: { ios: 'gearshape.fill', android: 'settings', web: 'settings' },
      },
    ],
  },
];

type Props = {
  visible: boolean;
  onClose: () => void;
};

/** Menú rápido con todas las pantallas de la app. */
export function AppMenu({ visible, onClose }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const go = (href: Href) => {
    onClose();
    router.navigate(href);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Cerrar menú" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={styles.handle} />
          <Text style={styles.title}>Menú</Text>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
            {GROUPS.map((group) => (
              <View key={group.title} style={styles.group}>
                <Text style={styles.groupTitle}>{group.title}</Text>
                <View style={styles.grid}>
                  {group.items.map((item) => (
                    <Pressable
                      key={item.title}
                      onPress={() => go(item.href)}
                      accessibilityRole="button"
                      accessibilityLabel={item.title}
                      style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}>
                      <View style={styles.iconWrap}>
                        <SymbolView name={item.icon} tintColor={home.ink} size={20} />
                      </View>
                      <Text style={styles.itemTitle}>{item.title}</Text>
                      <Text style={styles.chev}>›</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: home.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    maxHeight: '82%',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: home.line,
    marginBottom: 14,
  },
  title: {
    fontFamily: homeFonts.display,
    fontSize: 22,
    color: home.ink,
    marginBottom: 12,
  },
  list: {
    paddingBottom: 8,
    gap: 18,
  },
  group: {
    gap: 8,
  },
  groupTitle: {
    fontFamily: homeFonts.semibold,
    fontSize: 12,
    color: home.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  grid: {
    gap: 8,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: home.surface,
    borderWidth: 1,
    borderColor: home.line,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  itemPressed: {
    backgroundColor: home.orangeSoft,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: home.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: {
    flex: 1,
    fontFamily: homeFonts.bold,
    fontSize: 15,
    color: home.ink,
  },
  chev: {
    fontSize: 22,
    color: colors.inkFaint,
  },
});
