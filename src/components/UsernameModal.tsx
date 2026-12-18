import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { checkUsernameAvailable, type UsernameStatus } from '@/src/domain/googleAuth';
import { USERNAME_MAX, validateUsernameFormat } from '@/src/domain/username';
import { colors } from '@/src/theme/colors';

type Props = {
  /** Nombre o correo de la cuenta de Google, solo como saludo. */
  greeting?: string | null;
  /** Guarda el nombre. Si lanza, el mensaje se muestra en el modal. */
  onSubmit: (username: string) => Promise<void>;
  onCancel: () => void;
};

/** Resultado de la última consulta al servidor, ligado al nombre que se consultó. */
type Result = { name: string; status?: UsernameStatus; error?: string };

const DEBOUNCE_MS = 400;

/** Monta el componente solo cuando haga falta: al desmontarse se reinicia solo. */
export function UsernameModal({ greeting, onSubmit, onCancel }: Props) {
  const [value, setValue] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const name = value.trim();
  const formatError = name ? validateUsernameFormat(name) : null;

  useEffect(() => {
    if (!name || formatError) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const status = await checkUsernameAvailable(name);
        if (!cancelled) setResult({ name, status });
      } catch (error) {
        if (!cancelled) {
          setResult({
            name,
            error: error instanceof Error ? error.message : 'No se pudo comprobar el nombre.',
          });
        }
      }
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [name, formatError]);

  const current = result && result.name === name ? result : null;
  const checking = Boolean(name) && !formatError && !current;
  const available = current?.status?.state === 'available';
  const canSave = available && !saving;

  const submit = async () => {
    if (!canSave) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await onSubmit(name);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo guardar el nombre.');
    } finally {
      setSaving(false);
    }
  };

  let hint: { text: string; tone: 'ok' | 'bad' | 'muted' };
  if (!name) {
    hint = { text: 'De 3 a 20 caracteres: letras, números, punto o guion bajo.', tone: 'muted' };
  } else if (formatError) {
    hint = { text: formatError, tone: 'bad' };
  } else if (checking) {
    hint = { text: 'Comprobando disponibilidad…', tone: 'muted' };
  } else if (current?.error) {
    hint = { text: current.error, tone: 'bad' };
  } else if (current?.status?.state === 'available') {
    hint = { text: '✓ Disponible', tone: 'ok' };
  } else if (current?.status?.state === 'reserved') {
    hint = { text: 'Ese nombre no está permitido.', tone: 'bad' };
  } else if (current?.status?.state === 'invalid') {
    hint = { text: current.status.message, tone: 'bad' };
  } else {
    hint = { text: 'Ese nombre ya está en uso. Prueba con otro.', tone: 'bad' };
  }
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={saving ? undefined : onCancel}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? 24 : 0}>
        <View style={styles.card}>
          <Text style={styles.title}>Elige tu nombre de usuario</Text>
          <Text style={styles.sub}>
            {greeting ? `Hola, ${greeting}. ` : ''}Con este nombre entrarás a WifeApp. Debe ser único.
          </Text>

          <Text style={styles.label}>Nombre de usuario</Text>
          <View
            style={[
              styles.inputBox,
              hint.tone === 'bad' && name ? styles.inputBad : null,
              available ? styles.inputOk : null,
            ]}>
            <Text style={styles.at}>@</Text>
            <TextInput
              value={value}
              onChangeText={(text) => {
                setValue(text.replace(/\s/g, ''));
                setSubmitError(null);
              }}
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username-new"
              textContentType="username"
              maxLength={USERNAME_MAX + 5}
              placeholder="tu_usuario"
              placeholderTextColor={colors.inkFaint}
              returnKeyType="done"
              onSubmitEditing={submit}
              editable={!saving}
              style={styles.input}
            />
            {checking ? (
              <ActivityIndicator size="small" color={colors.primaryMid} />
            ) : null}
          </View>

          <Text
            style={[
              styles.hint,
              hint.tone === 'ok' && styles.hintOk,
              hint.tone === 'bad' && styles.hintBad,
            ]}>
            {hint.text}
          </Text>
          {submitError ? <Text style={[styles.hint, styles.hintBad]}>{submitError}</Text> : null}

          <Pressable
            onPress={submit}
            disabled={!canSave}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.primaryBtn,
              !canSave && styles.primaryBtnDisabled,
              pressed && canSave && { opacity: 0.8 },
            ]}>
            {saving ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryLabel}>Guardar y continuar</Text>
            )}
          </Pressable>
          <Pressable onPress={onCancel} disabled={saving} hitSlop={8} style={styles.cancel}>
            <Text style={styles.cancelLabel}>Cancelar</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 22,
  },
  title: {
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 20,
    color: colors.ink,
    letterSpacing: -0.4,
  },
  sub: {
    marginTop: 6,
    marginBottom: 16,
    fontFamily: 'DMSans_400Regular',
    fontSize: 13,
    lineHeight: 19,
    color: colors.inkMuted,
  },
  label: {
    fontFamily: 'DMSans_500Medium',
    fontSize: 12,
    color: colors.ink,
    marginBottom: 6,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 14,
    gap: 6,
  },
  inputBad: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerSoft,
  },
  inputOk: {
    borderColor: colors.success,
  },
  at: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 15,
    color: colors.inkMuted,
  },
  input: {
    flex: 1,
    minHeight: 46,
    fontFamily: 'DMSans_400Regular',
    fontSize: 15,
    color: colors.ink,
  },
  hint: {
    marginTop: 7,
    fontFamily: 'DMSans_500Medium',
    fontSize: 12,
    lineHeight: 17,
    color: colors.inkMuted,
  },
  hintOk: { color: colors.success },
  hintBad: { color: colors.danger },
  primaryBtn: {
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: '#111111',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  primaryBtnDisabled: {
    opacity: 0.35,
  },
  primaryLabel: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 15,
    color: '#FFFFFF',
  },
  cancel: {
    alignSelf: 'center',
    paddingVertical: 12,
  },
  cancelLabel: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 13,
    color: colors.inkMuted,
  },
});
