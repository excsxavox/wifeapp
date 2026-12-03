import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AvatarFace } from '@/src/components/AvatarFace';
import { PrimaryButton } from '@/src/components/PrimaryButton';
import { Screen } from '@/src/components/Screen';
import { useBudget } from '@/src/context/BudgetContext';
import { setSetting } from '@/src/db/queries';
import type { CompanionRole } from '@/src/db/types';
import { toastSuccess } from '@/src/domain/feedback';
import { colors } from '@/src/theme/colors';
import {
  type AvatarVariant,
  COMPANION_MOODS,
  avatarVariant,
  moodFromRatio,
  moodLabel,
  worstSpentRatio,
} from '@/src/theme/companions';

export default function CompaneroScreen() {
  const router = useRouter();
  const { settings, statuses, reloadSettings } = useBudget();

  // Cambios pendientes: no se guardan hasta pulsar "Guardar cambios".
  const [draftRole, setDraftRole] = useState<CompanionRole>(
    settings.companionRole ?? 'esposa'
  );
  const [draftVariant, setDraftVariant] = useState<AvatarVariant>(
    avatarVariant(settings.avatarSource)
  );
  const [saving, setSaving] = useState(false);

  const dirty =
    draftRole !== (settings.companionRole ?? 'esposa') ||
    draftVariant !== avatarVariant(settings.avatarSource);

  const ratio = worstSpentRatio(statuses);
  const mood = moodFromRatio(ratio);
  const percent = Math.round(ratio * 100);

  const save = async () => {
    setSaving(true);
    try {
      await setSetting('companionRole', draftRole);
      await setSetting('avatarSource', draftVariant);
      await reloadSettings();
      toastSuccess('Cambios guardados.');
      router.back();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      title="Compañero"
      subtitle="Elige el estilo y quién te acompaña en el portero."
      showBrand={false}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Avatar</Text>
        <Text style={styles.cardBody}>
          La burbuja usa este rostro. El dibujo cambia de cara según lo gastado:
          tranquilo hasta 45%, atento hasta 70%, molesto hasta 85%, enojado
          hasta 100% y furioso si te pasas.
        </Text>
        <View style={styles.preview}>
          <AvatarFace
            role={draftRole}
            mood={mood}
            variant={draftVariant}
            size={108}
            showLabel
          />
          <View style={styles.previewCopy}>
            <Text style={styles.previewTitle}>
              {moodLabel(draftRole, mood)}
            </Text>
            <Text style={styles.previewBody}>
              {statuses.length === 0
                ? 'Todavía no hay presupuesto para medir el enojo.'
                : `La categoría más gastada va al ${percent}%.`}
            </Text>
          </View>
        </View>
        <View style={styles.moodRow}>
          {COMPANION_MOODS.map((item) => (
            <View key={item} style={styles.moodItem}>
              <AvatarFace
                role={draftRole}
                mood={item}
                variant={draftVariant}
                size={44}
              />
              <Text style={styles.moodLabel}>{moodLabel(draftRole, item)}</Text>
            </View>
          ))}
        </View>
        <View style={styles.optionRow}>
          {(
            [
              { variant: 'pixel' as const, label: 'Pixelado' },
              { variant: 'adult' as const, label: 'Adulto' },
              { variant: 'disney' as const, label: 'Disney' },
            ] as const
          ).map((option) => (
            <Pressable
              key={option.variant}
              onPress={() => setDraftVariant(option.variant)}
              style={[
                styles.optionCard,
                draftVariant === option.variant && styles.optionCardActive,
              ]}>
              <AvatarFace
                role={draftRole}
                mood="happy"
                variant={option.variant}
                size={64}
              />
              <Text style={styles.optionLabel}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.optionRow}>
          {(
            [
              { role: 'esposa' as const, label: 'Chica' },
              { role: 'esposo' as const, label: 'Chico' },
            ] as const
          ).map((option) => (
            <Pressable
              key={option.role}
              onPress={() => setDraftRole(option.role)}
              style={[
                styles.optionCard,
                draftRole === option.role && styles.optionCardActive,
              ]}>
              <AvatarFace
                role={option.role}
                mood={draftRole === option.role ? mood : 'happy'}
                variant={draftVariant}
                size={72}
              />
              <Text style={styles.optionLabel}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
        <PrimaryButton
          label={saving ? 'Guardando…' : 'Guardar cambios'}
          onPress={save}
          disabled={!dirty || saving}
          style={{ marginTop: 4 }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
  },
  cardTitle: {
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 6,
  },
  cardBody: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 14,
    color: colors.inkMuted,
    lineHeight: 20,
    marginBottom: 12,
  },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  previewCopy: {
    flex: 1,
  },
  previewTitle: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 16,
    color: colors.ink,
  },
  previewBody: {
    marginTop: 4,
    fontFamily: 'DMSans_400Regular',
    fontSize: 13,
    color: colors.inkMuted,
    lineHeight: 18,
  },
  moodRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 14,
  },
  moodItem: {
    flex: 1,
    alignItems: 'center',
  },
  moodLabel: {
    marginTop: 4,
    fontFamily: 'DMSans_400Regular',
    fontSize: 9,
    color: colors.inkMuted,
    textAlign: 'center',
  },
  optionRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  optionCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 8,
    alignItems: 'center',
    backgroundColor: colors.bgElevated,
  },
  optionCardActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  optionLabel: {
    marginTop: 8,
    fontFamily: 'DMSans_700Bold',
    color: colors.ink,
  },
});
