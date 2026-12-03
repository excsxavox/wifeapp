/**
 * Extiende app.json. El plugin de Google Sign-In solo hace falta en iOS y exige el
 * esquema inverso del cliente iOS; en Android basta con el ID de cliente web
 * (EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID) y el SHA-1 registrado en Google Cloud.
 */
module.exports = ({ config }) => {
  const iosUrlScheme = process.env.GOOGLE_IOS_URL_SCHEME?.trim();
  const plugins = [...(config.plugins ?? [])];

  if (iosUrlScheme) {
    plugins.push(['react-native-nitro-google-signin', { iosUrlScheme }]);
  }

  return { ...config, plugins };
};
