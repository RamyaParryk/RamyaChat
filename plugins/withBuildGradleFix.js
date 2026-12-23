// 生成されるbuild.Gradleの書き方が古い部分を修正する

const { withAppBuildGradle } = require('@expo/config-plugins');

module.exports = function withBuildGradleFix(config) {
  return withAppBuildGradle(config, (config) => {
    if (config.modResults.language === 'groovy') {
      // 古い構文を検索して、推奨される新しい構文（最適化版）に置換する
      config.modResults.contents = config.modResults.contents.replace(
        /proguardFiles getDefaultProguardFile\("proguard-android\.txt"\), "proguard-rules\.pro"/g,
        'proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")'
      );
    }
    return config;
  });
};