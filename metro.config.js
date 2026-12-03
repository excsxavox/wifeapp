const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}

config.resolver.unstable_enablePackageExports = true;

// El backend (server/) no forma parte del bundle de la app: que Metro no lo vigile.
const serverDir = require('path').join(__dirname, 'server').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
config.resolver.blockList = [].concat(
  config.resolver.blockList ?? [],
  new RegExp(`^${serverDir}[\\\\/].*`)
);

// Required for expo-sqlite on web (SharedArrayBuffer / OPFS).
config.server.enhanceMiddleware = (middleware) => {
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    return middleware(req, res, next);
  };
};

module.exports = config;
