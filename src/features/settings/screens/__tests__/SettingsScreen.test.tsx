import { fireEvent, render, screen } from "@testing-library/react-native";
import { MIN_TOUCH_TARGET, minTouchTargetSize } from "@/shared/testing/touchTarget";
import { SettingsScreen } from "../SettingsScreen";
import { Linking, ScrollView, StyleSheet } from "react-native";
import { Card } from "@/shared/components/molecules/Card";
import { SCREEN_HORIZONTAL_PADDING, contentWidthStyle } from "@/shared/constants/layout";
import { colors, textStyles } from "@/shared/theme";

const mockBack = jest.fn();

jest.mock("expo-router", () => ({ useRouter: () => ({ back: mockBack }) }));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("../../components/DeleteAllDataRow", () => ({
  DeleteAllDataRow: () => {
    const { Text: MockText } = jest.requireActual<typeof import("react-native")>("react-native");
    return <MockText>全削除の行</MockText>;
  },
}));
jest.mock("../../components/ReminderSettingsSection", () => ({
  ReminderSettingsSection: () => null,
}));

beforeEach(() => {
  mockBack.mockReset();
});

it("すべてのデータを削除する行を出す", () => {
  render(<SettingsScreen />);
  expect(screen.getByText("全削除の行")).toBeOnTheScreen();
});

it("「ご意見・不具合を送る」でメールの作成画面を開く", () => {
  const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
  render(<SettingsScreen />);

  fireEvent.press(screen.getByText("ご意見・不具合を送る"));

  expect(openURL).toHaveBeenCalledWith(expect.stringMatching(/^mailto:/));
  openURL.mockRestore();
});

describe("SettingsScreen: 閉じる操作", () => {
  it("VoiceOverの閉じる操作（2本指でZ）で前の画面に戻る", () => {
    render(<SettingsScreen />);

    fireEvent(screen.getByTestId("settings-screen"), "accessibilityEscape");

    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("右上の閉じるボタンでも前の画面に戻る", () => {
    render(<SettingsScreen />);

    fireEvent.press(screen.getByRole("button", { name: "閉じる" }));

    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("右上の閉じるボタンは本体＋hitSlopで縦横44pt以上", () => {
    render(<SettingsScreen />);

    const size = minTouchTargetSize(screen.getByRole("button", { name: "閉じる" }));
    expect(size.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(size.width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  });
});

describe("SettingsScreen: 見出し", () => {
  it("画面タイトルと各セクション名だけが見出しとして読まれる", () => {
    render(<SettingsScreen />);

    const headers = screen.getAllByRole("header").map((h) => h.props.children);
    expect(headers).toEqual(["設定", "リマインド", "データ", "アプリについて", "プライバシーとサポート", "利用しているサービス"]);
  });
});

describe("SettingsScreen: タブ画面とそろえた見た目", () => {
  it("各セクションはタブ画面と同じ影付きの共通カードで描く", () => {
    render(<SettingsScreen />);

    const cards = screen.UNSAFE_getAllByType(Card);
    expect(cards).toHaveLength(5);
    for (const card of cards) {
      expect(card.props.elevation ?? "low").toBe("low");
      expect(card.props.padding).toBe(0);
    }
  });

  it("左右の余白と幅の上限はタブ画面と同じ値にする", () => {
    render(<SettingsScreen />);

    const content = StyleSheet.flatten(screen.UNSAFE_getByType(ScrollView).props.contentContainerStyle);
    expect(content.paddingHorizontal).toBe(SCREEN_HORIZONTAL_PADDING);
    const header = StyleSheet.flatten(screen.getByTestId("settings-header").props.style);
    expect(header.paddingHorizontal).toBe(SCREEN_HORIZONTAL_PADDING);
    expect(content).toMatchObject(contentWidthStyle);
    expect(header).toMatchObject(contentWidthStyle);
  });

  it("画面見出しはタブ画面と同じ22pt・太さ800で、拡大率に上限を付ける", () => {
    render(<SettingsScreen />);

    const title = screen.getByRole("header", { name: "設定" });
    expect(StyleSheet.flatten(title.props.style)).toMatchObject({ fontSize: 22, fontWeight: "800" });
    expect(title.props.maxFontSizeMultiplier).toBe(1.3);
  });

  it("セクション見出しは他の画面と同じ見出しの書式で、大文字化しない", () => {
    render(<SettingsScreen />);

    const sectionHeader = StyleSheet.flatten(screen.getByRole("header", { name: "アプリについて" }).props.style);
    expect(sectionHeader).toMatchObject({
      fontSize: textStyles.labelSm.fontSize,
      fontWeight: textStyles.labelSm.fontWeight,
      letterSpacing: textStyles.labelSm.letterSpacing,
    });
    expect(sectionHeader.textTransform).toBeUndefined();
  });

  it("行の区切り線はタブ画面と同じ色を使う", () => {
    render(<SettingsScreen />);

    const row = StyleSheet.flatten(screen.getByRole("link", { name: "プライバシーポリシー" }).props.style);
    expect(row).toMatchObject({ borderBottomColor: colors.divider, paddingHorizontal: 16, paddingVertical: 12 });
  });
});
