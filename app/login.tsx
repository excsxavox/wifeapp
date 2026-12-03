import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SymbolView } from 'expo-symbols';

import { UsernameModal } from '@/src/components/UsernameModal';
import { useBudget } from '@/src/context/BudgetContext';
import { getSettings } from '@/src/db/queries';
import {
  AuthError,
  continueAsGuest,
  getLocalAccountEmail,
  hasLocalAccount,
  loginLocalAccount,
  MIN_PASSWORD_LENGTH,
  registerLocalAccount,
  resetLocalAccount,
  type AuthField,
} from '@/src/domain/auth';
import { confirmAction, showAlert, toastSuccess } from '@/src/domain/feedback';
import { GoogleAuthError, claimUsername, signInWithGoogle } from '@/src/domain/googleAuth';
import { colors } from '@/src/theme/colors';

type TextInputHandle = ComponentRef<typeof TextInput>;
/** `form`: cuenta WifeApp (entrar o crear). `email`: solo correo y contraseña. */
type Panel = 'menu' | 'form' | 'email';
type FormMode = 'login' | 'register';
type FieldErrors = Partial<Record<AuthField, string>>;

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { reloadSettings } = useBudget();
  const [panel, setPanel] = useState<Panel>('menu');
  const [mode, setMode] = useState<FormMode>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [googleProfile, setGoogleProfile] = useState<{ email: string; name: string | null } | null>(
    null
  );
  const [hasAccount, setHasAccount] = useState(false);
  const [savedEmail, setSavedEmail] = useState<string | null>(null);
  const passwordRef = useRef<TextInputHandle>(null);
  // En pantallas altas el flex libre dejaba un hueco enorme; limitamos el hero.
  const heroHeight = Math.min(Math.max(windowHeight * 0.34, 230), 290);

  useEffect(() => {
    let active = true;
    (async () => {
      const exists = await hasLocalAccount();
      const saved = await getLocalAccountEmail();
      if (!active) return;
      setHasAccount(exists);
      setSavedEmail(exists ? saved : null);
    })();
    return () => {
      active = false;
    };
  }, []);

  const finishAuth = async () => {
    await reloadSettings();
    const next = await getSettings();
    if (next.setupComplete) {
      router.replace('/(tabs)');
    } else {
      router.replace('/onboarding');
    }
  };

  const clearError = (field: AuthField) =>
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));

  const openForm = (target: 'form' | 'email' = 'form') => {
    setErrors({});
    setPassword('');
    setShowPassword(false);
    if (hasAccount || target === 'email') {
      setMode('login');
      setEmail(savedEmail ?? '');
    } else {
      setMode('register');
      setEmail('');
    }
    setPanel(target);
  };

  const emailOnly = panel === 'email';
  const formMode: FormMode = emailOnly ? 'login' : mode;

  const switchMode = (next: FormMode) => {
    if (next === mode) return;
    setErrors({});
    setPassword('');
    setMode(next);
  };

  const handleAuthError = (error: unknown, title: string) => {
    if (error instanceof AuthError) {
      if (error.code === 'no_account') {
        setHasAccount(false);
        setSavedEmail(null);
        setMode('register');
        setErrors({});
        showAlert('Sin cuenta guardada', error.message);
        return;
      }
      if (error.field) {
        setErrors({ [error.field]: error.message });
        return;
      }
    }
    showAlert(title, error instanceof Error ? error.message : 'Intenta de nuevo');
  };

  const onGuest = async () => {
    setBusy(true);
    try {
      await continueAsGuest();
      await finishAuth();
    } catch (error) {
      showAlert('Error', error instanceof Error ? error.message : 'No se pudo continuar');
    } finally {
      setBusy(false);
    }
  };

  const onLogin = async () => {
    if (busy) return;
    setErrors({});
    setBusy(true);
    try {
      await loginLocalAccount(email, password);
      await finishAuth();
    } catch (error) {
      handleAuthError(error, 'No se pudo entrar');
    } finally {
      setBusy(false);
    }
  };

  const createAccount = async (replace: boolean) => {
    setBusy(true);
    try {
      await registerLocalAccount(email, password, { replace });
      toastSuccess('Cuenta creada. ¡Bienvenido!');
      await finishAuth();
    } catch (error) {
      handleAuthError(error, 'No se pudo crear la cuenta');
    } finally {
      setBusy(false);
    }
  };

  const onRegister = async () => {
    if (busy) return;
    setErrors({});
    if (password.trim().length < MIN_PASSWORD_LENGTH) {
      setErrors({
        password: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
      });
      return;
    }
    if (hasAccount) {
      confirmAction(
        'Reemplazar cuenta',
        `Ya hay una cuenta guardada en este dispositivo${savedEmail ? ` (${savedEmail})` : ''}. Si creas otra, la anterior dejará de funcionar. Tus gastos y metas se conservan.`,
        'Reemplazar',
        () => createAccount(true)
      );
      return;
    }
    await createAccount(false);
  };

  const onSubmit = () => (formMode === 'login' ? onLogin() : onRegister());

  const onForgot = () => {
    confirmAction(
      'Restablecer cuenta',
      'Se borrará la cuenta guardada en este dispositivo. Tus gastos, metas y ajustes se conservan y podrás crear una cuenta nueva.',
      'Restablecer',
      async () => {
        await resetLocalAccount();
        setHasAccount(false);
        setSavedEmail(null);
        setMode('register');
        setPassword('');
        setErrors({});
        toastSuccess('Cuenta restablecida. Crea una nueva.');
      }
    );
  };

  const onGoogle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await signInWithGoogle();
      if (result.kind === 'cancelled') return;
      if (result.kind === 'needsUsername') {
        // Cuenta nueva: hay que elegir el nombre de usuario antes de entrar.
        setGoogleProfile({ email: result.email, name: result.name });
        return;
      }
      toastSuccess(`Hola, ${result.username}`);
      await finishAuth();
    } catch (error) {
      const title =
        error instanceof GoogleAuthError && error.code !== 'failed'
          ? 'Google no disponible'
          : 'No se pudo entrar con Google';
      showAlert(title, error instanceof Error ? error.message : 'Intenta de nuevo');
    } finally {
      setBusy(false);
    }
  };

  const onUsernameChosen = async (username: string) => {
    const saved = await claimUsername(username);
    setGoogleProfile(null);
    toastSuccess(`Hola, ${saved}`);
    await finishAuth();
  };

  const heroBlockHeight = heroHeight + insets.top;

  const submitLabel =
    formMode === 'login'
      ? busy
        ? 'Entrando…'
        : 'Entrar'
      : busy
        ? 'Creando…'
        : 'Crear cuenta y continuar';

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={['#FFC49A', '#FFB27A', '#F0A06A']}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={[
          styles.hero,
          {
            height: heroBlockHeight,
            paddingTop: insets.top + 10,
          },
        ]}>
        <View style={styles.heroCopy}>
          <View style={styles.brandRow}>
            <Text style={styles.brand}>WifeApp</Text>
            <SymbolView
              name={{ ios: 'heart.fill', android: 'favorite', web: 'favorite' }}
              tintColor={colors.ink}
              size={16}
              style={styles.brandHeart}
            />
          </View>
          <Text style={styles.heroTitle}>Tu dinero, en buenas manos.</Text>
          <Text style={styles.heroSub}>
            Tu pareja virtual para cuidar tus gastos.
          </Text>
        </View>
      </LinearGradient>

      {/* Fuera del gradient: en Android overflow:hidden recorta si van dentro. */}
      <View
        pointerEvents="none"
        style={[styles.coupleWrap, { top: heroBlockHeight - 150 }]}>
        <Image
          source={require('../assets/companions/esposo.png')}
          style={[styles.coupleImg, styles.coupleLeft]}
          resizeMode="cover"
        />
        <Image
          source={require('../assets/companions/esposa.png')}
          style={[styles.coupleImg, styles.coupleRight]}
          resizeMode="cover"
        />
      </View>

      <KeyboardAvoidingView
        style={[styles.sheetWrap, { marginTop: -36 }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 16) },
          ]}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
            contentContainerStyle={styles.sheetContent}>
            <Text style={styles.welcome}>Bienvenido a WifeApp</Text>

            {panel === 'menu' ? (
              <>
                <AuthButton
                  variant="dark"
                  label="Continuar con cuenta WifeApp"
                  icon="key"
                  onPress={() => openForm('form')}
                  disabled={busy}
                />
                <AuthButton
                  variant="outline"
                  label="Continuar con Google"
                  icon="google"
                  onPress={onGoogle}
                  disabled={busy}
                />
                <AuthButton
                  variant="outline"
                  label="Continuar con correo"
                  icon="mail"
                  onPress={() => openForm('email')}
                  disabled={busy}
                />
                <Pressable
                  onPress={onGuest}
                  disabled={busy}
                  style={({ pressed }) => [
                    styles.guestLink,
                    pressed && { opacity: 0.7 },
                  ]}>
                  {busy ? (
                    <ActivityIndicator color={colors.primaryMid} />
                  ) : (
                    <Text style={styles.guestText}>Continuar sin cuenta</Text>
                  )}
                </Pressable>
              </>
            ) : (
              <View style={styles.form}>
                <Pressable
                  onPress={() => setPanel('menu')}
                  disabled={busy}
                  style={styles.backRow}>
                  <Text style={styles.backText}>← Volver</Text>
                </Pressable>

                {hasAccount && !emailOnly ? (
                  <View style={styles.tabs}>
                    <ModeTab
                      label="Entrar"
                      active={mode === 'login'}
                      onPress={() => switchMode('login')}
                    />
                    <ModeTab
                      label="Crear cuenta"
                      active={mode === 'register'}
                      onPress={() => switchMode('register')}
                    />
                  </View>
                ) : null}

                <Text style={styles.formTitle}>
                  {emailOnly
                    ? 'Entra con tu correo'
                    : formMode === 'login'
                      ? 'Entra con tu cuenta'
                      : 'Crea tu cuenta WifeApp'}
                </Text>
                {emailOnly && !hasAccount ? (
                  <Text style={styles.notice}>
                    No hay ninguna cuenta guardada en este dispositivo. Crea una con «Continuar con
                    cuenta WifeApp».
                  </Text>
                ) : null}
                {formMode === 'register' && hasAccount ? (
                  <Text style={styles.notice}>
                    Ya hay una cuenta guardada en este dispositivo
                    {savedEmail ? ` (${savedEmail})` : ''}. Crear otra la reemplaza; tus gastos y metas se
                    conservan.
                  </Text>
                ) : null}
                {formMode === 'register' && !hasAccount ? (
                  <Text style={styles.noticeSoft}>
                    Tu cuenta se guarda solo en este dispositivo.
                  </Text>
                ) : null}

                <AuthInput
                  label={emailOnly ? 'Correo' : 'Nombre'}
                  value={email}
                  onChangeText={(text) => {
                    setEmail(text);
                    clearError('email');
                  }}
                  error={errors.email}
                  autoCapitalize={emailOnly ? 'none' : 'words'}
                  autoCorrect={false}
                  autoComplete={emailOnly ? 'email' : 'username'}
                  textContentType={emailOnly ? 'emailAddress' : 'username'}
                  keyboardType={emailOnly ? 'email-address' : 'default'}
                  returnKeyType="next"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  placeholder={emailOnly ? 'tu@correo.com' : 'Tu nombre'}
                  editable={!busy}
                />

                <AuthInput
                  ref={passwordRef}
                  label="Contraseña"
                  value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    clearError('password');
                  }}
                  error={errors.password}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete={formMode === 'login' ? 'current-password' : 'new-password'}
                  textContentType={formMode === 'login' ? 'password' : 'newPassword'}
                  returnKeyType="done"
                  onSubmitEditing={onSubmit}
                  placeholder={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres`}
                  editable={!busy}
                  right={
                    <Pressable
                      onPress={() => setShowPassword((value) => !value)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                      <Text style={styles.showText}>{showPassword ? 'Ocultar' : 'Mostrar'}</Text>
                    </Pressable>
                  }
                />

                <AuthButton
                  variant="dark"
                  label={submitLabel}
                  onPress={onSubmit}
                  disabled={busy}
                  loading={busy}
                />

                {formMode === 'login' && hasAccount ? (
                  <Pressable
                    onPress={onForgot}
                    disabled={busy}
                    hitSlop={8}
                    style={styles.forgotLink}>
                    <Text style={styles.forgotText}>¿Olvidaste tu contraseña?</Text>
                  </Pressable>
                ) : null}
              </View>
            )}

            <Text style={styles.legal}>
              Al continuar, aceptas los{' '}
              <Text style={styles.legalLink}>Términos</Text> y la{' '}
              <Text style={styles.legalLink}>Privacidad</Text>.
            </Text>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>

      {googleProfile ? (
        <UsernameModal
          greeting={googleProfile.name ?? googleProfile.email}
          onSubmit={onUsernameChosen}
          onCancel={() => setGoogleProfile(null)}
        />
      ) : null}
    </View>
  );
}

function ModeTab({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      style={[styles.tab, active && styles.tabActive]}>
      <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
    </Pressable>
  );
}

function AuthInput({
  label,
  error,
  right,
  ref,
  ...inputProps
}: TextInputProps & {
  label: string;
  error?: string;
  right?: ReactNode;
  ref?: Ref<TextInputHandle>;
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.inputBox, error ? styles.inputBoxError : null]}>
        <TextInput
          ref={ref}
          placeholderTextColor={colors.inkFaint}
          style={styles.input}
          {...inputProps}
        />
        {right}
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

function AuthButton({
  label,
  onPress,
  variant,
  icon,
  disabled,
  loading,
  tag,
}: {
  label: string;
  onPress: () => void;
  variant: 'dark' | 'outline';
  icon?: 'key' | 'google' | 'mail';
  disabled?: boolean;
  loading?: boolean;
  tag?: string;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.authBtn,
        variant === 'dark' ? styles.authBtnDark : styles.authBtnOutline,
        (pressed || disabled) && { opacity: 0.75 },
      ]}>
      {loading ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}
      {icon === 'key' ? (
        <SymbolView
          name={{ ios: 'key.fill', android: 'vpn_key', web: 'vpn_key' }}
          tintColor="#FFFFFF"
          size={18}
        />
      ) : null}
      {icon === 'mail' ? (
        <SymbolView
          name={{ ios: 'envelope.fill', android: 'mail', web: 'mail' }}
          tintColor={colors.primaryMid}
          size={18}
        />
      ) : null}
      {icon === 'google' ? <Text style={styles.googleG}>G</Text> : null}
      <Text
        style={[
          styles.authBtnLabel,
          variant === 'outline' && styles.authBtnLabelDark,
        ]}>
        {label}
      </Text>
      {tag ? (
        <View style={styles.tag}>
          <Text style={styles.tagText}>{tag}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.primary,
  },
  hero: {
    width: '100%',
    paddingHorizontal: 24,
    zIndex: 1,
  },
  heroCopy: {
    zIndex: 4,
    elevation: 4,
    maxWidth: '62%',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  brand: {
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 18,
    color: colors.ink,
    letterSpacing: -0.3,
  },
  brandHeart: {
    marginTop: 1,
  },
  heroTitle: {
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 28,
    lineHeight: 34,
    color: colors.ink,
    letterSpacing: -0.8,
  },
  heroSub: {
    marginTop: 8,
    fontFamily: 'DMSans_400Regular',
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(58, 42, 31, 0.72)',
  },
  coupleWrap: {
    position: 'absolute',
    right: 10,
    height: 140,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    gap: -20,
    zIndex: 2,
  },
  coupleImg: {
    width: 112,
    height: 128,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.55)',
    backgroundColor: '#E89555',
  },
  coupleLeft: {
    transform: [{ rotate: '-4deg' }, { translateY: 8 }],
    zIndex: 1,
  },
  coupleRight: {
    transform: [{ rotate: '5deg' }, { translateY: 0 }],
    zIndex: 2,
  },
  sheetWrap: {
    flex: 1,
    zIndex: 3,
  },
  sheet: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 22,
    paddingHorizontal: 22,
  },
  sheetContent: {
    flexGrow: 1,
    paddingBottom: 8,
  },
  welcome: {
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 22,
    color: colors.ink,
    marginBottom: 18,
    letterSpacing: -0.4,
  },
  authBtn: {
    minHeight: 52,
    borderRadius: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 10,
  },
  authBtnDark: {
    backgroundColor: '#111111',
  },
  authBtnOutline: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  authBtnLabel: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 15,
    color: '#FFFFFF',
  },
  authBtnLabelDark: {
    color: colors.ink,
  },
  googleG: {
    fontFamily: 'Manrope_800ExtraBold',
    fontSize: 16,
    color: '#4285F4',
  },
  tag: {
    backgroundColor: colors.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  tagText: {
    fontFamily: 'DMSans_700Bold',
    fontSize: 10,
    color: colors.accent,
  },
  guestLink: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  guestText: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 14,
    color: colors.primaryMid,
  },
  form: {
    marginBottom: 8,
  },
  backRow: {
    marginBottom: 10,
  },
  backText: {
    fontFamily: 'DMSans_500Medium',
    fontSize: 13,
    color: colors.inkMuted,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.bgElevated,
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  tab: {
    flex: 1,
    minHeight: 38,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabLabel: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 13,
    color: colors.inkMuted,
  },
  tabLabelActive: {
    color: colors.ink,
  },
  formTitle: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 10,
  },
  notice: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 12,
    lineHeight: 17,
    color: colors.warning,
    backgroundColor: colors.warningSoft,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 14,
  },
  noticeSoft: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 12,
    color: colors.inkMuted,
    marginBottom: 14,
    marginTop: -4,
  },
  fieldWrap: {
    marginBottom: 12,
  },
  fieldLabel: {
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
    gap: 8,
  },
  inputBoxError: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerSoft,
  },
  input: {
    flex: 1,
    minHeight: 46,
    fontFamily: 'DMSans_400Regular',
    fontSize: 14,
    color: colors.ink,
  },
  showText: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 12,
    color: colors.accent,
  },
  errorText: {
    marginTop: 5,
    fontFamily: 'DMSans_500Medium',
    fontSize: 12,
    color: colors.danger,
  },
  forgotLink: {
    alignSelf: 'center',
    paddingVertical: 10,
  },
  forgotText: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 13,
    color: colors.accent,
  },
  legal: {
    marginTop: 8,
    textAlign: 'center',
    fontFamily: 'DMSans_400Regular',
    fontSize: 11,
    lineHeight: 16,
    color: colors.inkFaint,
  },
  legalLink: {
    textDecorationLine: 'underline',
    color: colors.inkMuted,
  },
});
