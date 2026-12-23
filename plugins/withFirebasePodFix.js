const { withPodfile } = require('expo/config-plugins');

module.exports = function withFirebasePodFix(config) {
  return withPodfile(config, (config) => {
    let contents = config.modResults.contents;

    // 1. Firebase SPMを無効化
    if (!contents.includes('$RNFirebaseDisableSPM = true')) {
      contents = contents.replace(
        'prepare_react_native_project!',
        `prepare_react_native_project!

$RNFirebaseDisableSPM = true`
      );
    }

    // 2. Firebase / GoogleUtilities の module map 問題対策
    if (!contents.includes('use_modular_headers!')) {
      contents = contents.replace(
        /platform :ios,([^\n]+)\n/,
        (match) => `${match}\nuse_modular_headers!\n`
      );
    }

    config.modResults.contents = contents;
    return config;
  });
};