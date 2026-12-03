/** Nombre de usuario: 3 a 20 caracteres (letras, números, punto o guion bajo). Igual que el servidor. */
export const USERNAME_PATTERN = /^[A-Za-z0-9_.]{3,20}$/;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;

/** Devuelve el mensaje de error del formato, o `null` si es válido. */
export function validateUsernameFormat(value: string): string | null {
  const name = value.trim();
  if (!name) return 'Escribe un nombre de usuario.';
  if (name.length < USERNAME_MIN) return `Mínimo ${USERNAME_MIN} caracteres.`;
  if (name.length > USERNAME_MAX) return `Máximo ${USERNAME_MAX} caracteres.`;
  if (!USERNAME_PATTERN.test(name)) {
    return 'Solo letras, números, punto (.) y guion bajo (_), sin espacios.';
  }
  return null;
}
