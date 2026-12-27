/**
 * Web版で使う、expo-notificationsの代わり。
 * expo-notificationsはWebで予約や応答の取得に対応しておらず、起動時に例外になる。
 * Web版は動作確認にだけ使うため、通知は「許可されていない端末」と同じ振る舞いにする。
 */
const denied = async () => ({
  status: "denied",
  granted: false,
  canAskAgain: false,
  expires: "never",
});

module.exports = {
  AndroidImportance: { DEFAULT: 5, HIGH: 6 },
  DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
  IosAuthorizationStatus: { NOT_DETERMINED: 0, DENIED: 1, AUTHORIZED: 2, PROVISIONAL: 3 },
  SchedulableTriggerInputTypes: { DATE: "date" },
  cancelScheduledNotificationAsync: async () => {},
  clearLastNotificationResponse: () => {},
  getAllScheduledNotificationsAsync: async () => [],
  getExpoPushTokenAsync: async () => {
    throw new Error("Web版ではPushトークンを取得できない");
  },
  getPermissionsAsync: denied,
  requestPermissionsAsync: denied,
  scheduleNotificationAsync: async () => "web-stub",
  setNotificationChannelAsync: async () => null,
  setNotificationHandler: () => {},
  useLastNotificationResponse: () => null,
};
