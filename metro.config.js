const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");
const config = getDefaultConfig(__dirname);
// Web版は動作確認にだけ使う。Webに対応していないexpo-notificationsを、何もしない代わりに差し替える
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === "web" && moduleName === "expo-notifications") {
    return {
      type: "sourceFile",
      filePath: path.join(__dirname, "web-stubs/expo-notifications.js"),
    };
  }
  return (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = withNativeWind(config, { input: "./global.css" });
