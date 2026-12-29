import path from "path";
import type { ReactNode } from "react";
import type { ExpoConfig } from "expo/config";
import { screen } from "@testing-library/react-native";
import type * as RouterTestingLibrary from "expo-router/testing-library";

/** app.jsonに設定プラグインを適用した、ビルドに埋め込まれるのと同じアプリ設定 */
function mockLoadAppConfig(): ExpoConfig {
  const { createRequire } = jest.requireActual("module");
  const { getConfig } = createRequire(__filename)("@expo/config");
  return getConfig(path.resolve(__dirname, "../.."), { skipSDKVersionRequirement: true }).exp;
}

function mockScreen(label: string) {
  const { Text } = jest.requireActual("react-native");
  return function MockScreen() {
    return <Text>{label}</Text>;
  };
}

// jest-expoのexpo-constantsはapp.jsonを読まないため、ルーターが参照する設定を実物に差し替える
jest.mock("expo-constants", () => {
  const actual = jest.requireActual("expo-constants");
  return {
    __esModule: true,
    ...actual,
    default: { ...actual.default, expoConfig: mockLoadAppConfig() },
  };
});
jest.mock("../../global.css", () => ({}));
jest.mock("@/shared/services/storage", () => ({ removeExpiredBackups: async () => {} }));
jest.mock("@/features/consent/components/ConsentGate", () => ({
  ConsentGate: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/features/practice/screens/PracticeScreen", () => ({
  PracticeScreen: mockScreen("練習画面"),
}));
jest.mock("@/features/progress/screens/ProgressScreen", () => ({
  ProgressScreen: mockScreen("進捗画面"),
}));
jest.mock("@/features/tuner/screens/TunerScreen", () => ({
  TunerScreen: mockScreen("チューナー画面"),
}));
jest.mock("@/features/settings/screens/SettingsScreen", () => ({
  SettingsScreen: mockScreen("設定画面"),
}));
jest.mock("@/features/reminder/components/ReminderBridge", () => ({ ReminderBridge: () => null }));
jest.mock("@/features/practice/components/RecentVideoRecorder", () => ({
  RecentVideoRecorder: () => null,
}));
jest.mock("@/features/practice/components/VideoTitleResolver", () => ({ VideoTitleResolver: () => null }));
jest.mock("@/features/practice/components/PracticeDraftKeeper", () => ({
  PracticeDraftKeeper: () => null,
}));

// expo-router/testing-libraryは読み込み時にreanimatedを空のモックへ差し替えるため、共通セットアップのモックを先に読み込んでおく
jest.requireMock("react-native-reanimated");
const { renderRouter } = jest.requireActual<typeof RouterTestingLibrary>("expo-router/testing-library");

const APP_DIR = path.resolve(__dirname, "../app");

describe("外部から開かれたguitar-lovers://のリンク", () => {
  it("アプリの設定でサイトマップを無効にしている", () => {
    expect(mockLoadAppConfig().extra?.router?.sitemap).toBe(false);
  });

  it("/_sitemapを開くとサイトマップではなく練習タブが出る", () => {
    const router = renderRouter(APP_DIR, { initialUrl: "/_sitemap" });

    expect(screen.queryByText("Sitemap")).toBeNull();
    expect(screen.getByText("練習画面")).toBeOnTheScreen();
    expect(router.getPathname()).toBe("/practice");
  });

  it("存在しないパスを開くとUnmatched Routeではなく練習タブが出る", () => {
    const router = renderRouter(APP_DIR, { initialUrl: "/does-not-exist" });

    expect(screen.queryByText("Unmatched Route")).toBeNull();
    expect(screen.getByText("練習画面")).toBeOnTheScreen();
    expect(router.getPathname()).toBe("/practice");
  });

  it.each(["/tuner", "/(tabs)/tuner", "/tuner?x=1", "/settings"])(
    "既存の画面を指すリンク%sで起動しても、その画面ではなく練習タブが出る",
    (initialUrl) => {
      const router = renderRouter(APP_DIR, { initialUrl });

      expect(screen.queryByText("チューナー画面")).toBeNull();
      expect(screen.queryByText("設定画面")).toBeNull();
      expect(screen.getByText("練習画面")).toBeOnTheScreen();
      expect(router.getPathname()).toBe("/practice");
    },
  );

  it("リンクなしの通常起動は練習タブが出る", () => {
    const router = renderRouter(APP_DIR, { initialUrl: "/" });

    expect(screen.getByText("練習画面")).toBeOnTheScreen();
    expect(router.getPathname()).toBe("/practice");
  });
});
