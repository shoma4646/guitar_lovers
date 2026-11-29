import { ScrollView, StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";
import type { PracticeSession } from "@/shared/types/models";
import { countNestedVerticalScrolls, isInsideVerticalScroll } from "@/shared/testing/sheetScroll";
import { RecentSessionsSheet } from "../RecentSessionsSheet";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

function renderSheet(sessions: PracticeSession[]) {
  render(
    <RecentSessionsSheet
      visible
      onClose={jest.fn()}
      sessions={sessions}
      onDelete={jest.fn()}
      onAddPress={jest.fn()}
    />,
  );
}

describe("RecentSessionsSheet", () => {
  it("記録が1件以上あるとき「長押しで削除」を表示する", () => {
    renderSheet([{ id: "s1", date: new Date(2026, 9, 20, 9).toISOString(), duration: 54000 }]);
    expect(screen.getByText("長押しで削除")).toBeTruthy();
  });

  it("記録が0件のとき「長押しで削除」を出さない", () => {
    renderSheet([]);
    expect(screen.getByText("練習記録がありません")).toBeTruthy();
    expect(screen.queryByText("長押しで削除")).toBeNull();
  });
});

describe("RecentSessionsSheet のスクロール", () => {
  it("記録の一覧は自前のスクロール1つの中に描き、シートのスクロールと二重にしない", () => {
    renderSheet([{ id: "s1", date: new Date(2026, 9, 20, 9).toISOString(), duration: 54000 }]);

    expect(isInsideVerticalScroll(screen.getByText("長押しで削除"))).toBe(false);
    expect(countNestedVerticalScrolls()).toBe(0);
  });
});

function makeSessions(count: number): PracticeSession[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    date: new Date(2026, 9, 20 - i, 9).toISOString(),
    duration: 600,
  }));
}

describe("RecentSessionsSheet の一覧の高さ", () => {
  it("一覧のスクロールに固定の maxHeight を持たず、シートの上限まで縮みながら伸びる", () => {
    renderSheet(makeSessions(12));
    const [scroll] = screen.UNSAFE_getAllByType(ScrollView);
    const style = StyleSheet.flatten(scroll.props.style);
    expect(style.maxHeight).toBeUndefined();
    expect(style.height).toBeUndefined();
    expect(style.flexShrink).toBe(1);
  });

  it("記録の行は1枚のカードの中に並び、先頭以外の行は上に区切り線を持つ", () => {
    renderSheet(makeSessions(3));
    const rows = screen.getAllByLabelText(/月\d+日、練習/);
    expect(rows).toHaveLength(3);
    const borders = rows.map((row) => StyleSheet.flatten(row.props.style).borderTopWidth ?? 0);
    expect(borders).toEqual([0, 1, 1]);
  });
});
