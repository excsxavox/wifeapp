import { type Href, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/src/components/Screen';
import { colors } from '@/src/theme/colors';
import { home, homeFonts, type SymbolName } from '@/src/theme/home';

type Tone = { tint: string; ink: string };

const ORANGE: Tone = { tint: home.orangeSoft, ink: home.orangeInk };
const BLUE: Tone = { tint: '#E8EEFC', ink: '#2F57B5' };
const PURPLE: Tone = { tint: '#F1E9FA', ink: '#6E3FA8' };
const NEUTRAL: Tone = { tint: '#F1ECE6', ink: '#5A4C42' };

type LinkItem = {
  href: Href;
  title: string;
  subtitle: string;
  icon: SymbolName;
  tone: Tone;
};

const SECTIONS: { title: string; items: LinkItem[] }[] = [
  {
    title: 'Tu progreso',
    items: [
      {
        href: '/metas' as Href,
        title: 'Metas de ahorro',
        subtitle: 'Viaje, fondo… y su progreso',
        icon: { ios: 'flag.fill', android: 'flag', web: 'flag' },
        tone: ORANGE,
      },
      {
        href: '/constancia',
        title: 'Constancia y rangos',
        subtitle: 'Racha, niveles y cómo subir',
        icon: {
          ios: 'flame.fill',
          android: 'local_fire_department',
          web: 'local_fire_department',
        },
        tone: ORANGE,
      },
      {
        href: '/metricas',
        title: 'Métricas KDA',
        subtitle: 'Aciertos, deslices y detalle',
        icon: { ios: 'chart.bar.fill', android: 'bar_chart', web: 'bar_chart' },
        tone: BLUE,
      },
    ],
  },
  {
    title: 'Dinero',
    items: [
      {
        href: '/historial',
        title: 'Historial',
        subtitle: 'Todo lo registrado este período',
        icon: { ios: 'list.bullet', android: 'receipt_long', web: 'receipt_long' },
        tone: NEUTRAL,
      },
      {
        href: '/apps-vigiladas',
        title: 'Apps vigiladas',
        subtitle: 'Qué apps cuida el portero',
        icon: { ios: 'shield.fill', android: 'shield', web: 'shield' },
        tone: PURPLE,
      },
    ],
  },
  {
    title: 'Cuenta',
    items: [
      {
        href: '/perfil',
        title: 'Mi perfil',
        subtitle: 'Avatar animado y compañero/a',
        icon: { ios: 'person.fill', android: 'person', web: 'person' },
        tone: ORANGE,
      },
      {
        href: '/ajustes',
        title: 'Ajustes',
        subtitle: 'PIN, moneda, permisos y cerrar sesión',
        icon: { ios: 'gearshape.fill', android: 'settings', web: 'settings' },
        tone: NEUTRAL,
      },
    ],
  },
];

export default function MasScreen() {
  const router = useRouter();

  return (
    <Screen
      title="Más"
      subtitle="Todo lo que necesitas, en su lugar."
      background={home.bg}
      brandMinimal>
      {SECTIONS.map((section) => (
        <View key={section.title} style={styles.section}>
          <Text style={styles.sectionTitle}>{section.title}</Text>
          <View style={styles.menu}>
            {section.items.map((link) => (
              <Pressable
                key={link.title}
                style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
                onPress={() => router.navigate(link.href)}
                accessibilityRole="button">
                <View style={[styles.iconWrap, { backgroundColor: link.tone.tint }]}>
                  <SymbolView name={link.icon} tintColor={link.tone.ink} size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>{link.title}</Text>
                  <Text style={styles.itemSub}>{link.subtitle}</Text>
                </View>
                <Text style={styles.chev}>›</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: 18,
  },
  sectionTitle: {
    fontFamily: homeFonts.heading,
    fontSize: 15,
    color: home.ink,
    marginBottom: 10,
  },
  menu: {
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
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  itemPressed: {
    backgroundColor: colors.limeSoft,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: {
    fontFamily: homeFonts.bold,
    fontSize: 14,
    color: home.ink,
  },
  itemSub: {
    marginTop: 3,
    fontFamily: homeFonts.body,
    fontSize: 12,
    color: home.muted,
  },
  chev: {
    fontSize: 22,
    color: colors.inkFaint,
  },
});
