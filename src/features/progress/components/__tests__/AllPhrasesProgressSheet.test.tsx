import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { countNestedVerticalScrolls, isInsideVerticalScroll } from "@/shared/testing/sheetScroll";
import type { GraduatedPhraseSummary } from "@/features/progress/lib/phraseProgress";
import { AllPhrasesProgressSheet } from "../AllPhrasesProgressSheet";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

describe("AllPhrasesProgressSheet のスクロール", () => {
  it("切り替えはスクロールの外に置き、一覧は自前のスクロール1つだけで描く", () => {
    render(
      <AllPhrasesProgressSheet onSelect={jest.fn()} onRaiseTarget={jest.fn()} visible onClose={jest.fn()} inProgress={[]} graduated={[]} initialKind="active" />,
    );

    expect(isInsideVerticalScroll(screen.getByRole("tab", { name: /上達中/ }))).toBe(false);
    expect(countNestedVerticalScrolls()).toBe(0);
  });
});

describe("AllPhrasesProgressSheet の一覧の高さ", () => {
  it("一覧は固定の高さで止めず、シートの上限まで伸びて縮められる", () => {
    render(
      <AllPhrasesProgressSheet onSelect={jest.fn()} onRaiseTarget={jest.fn()} visible onClose={jest.fn()} inProgress={[]} graduated={[]} initialKind="active" />,
    );

    const style = StyleSheet.flatten(screen.getByTestId("all-phrases-progress-scroll").props.style);
    expect(style.maxHeight).toBeUndefined();
    expect(style.flexShrink).toBe(1);
    expect(style.marginTop).toBe(12);
  });
});

describe("AllPhrasesProgressSheet を開いたときのタブ", () => {
  function sheet(visible: boolean, initialKind: "active" | "graduated") {
    return (
      <AllPhrasesProgressSheet onSelect={jest.fn()}
        onRaiseTarget={jest.fn()}
        visible={visible}
        onClose={jest.fn()}
        inProgress={[]}
        graduated={[]}
        initialKind={initialKind}
      />
    );
  }

  function expectGraduatedSelected() {
    expect(screen.getByRole("tab", { name: /卒業/ })).toBeSelected();
    expect(screen.getByRole("tab", { name: /上達中/ })).not.toBeSelected();
    expect(screen.getByText("卒業したフレーズはまだありません")).toBeTruthy();
  }

  it("閉じた状態で置かれた後、画面で「卒業」を選んでから開くと「卒業」の一覧で開く", () => {
    const { rerender } = render(sheet(false, "active"));

    rerender(sheet(true, "graduated"));

    expectGraduatedSelected();
  });

  it("シートの中で「上達中」に切り替えて閉じても、画面が「卒業」のままなら次も「卒業」で開く", () => {
    const { rerender } = render(sheet(false, "active"));
    rerender(sheet(true, "graduated"));
    fireEvent.press(screen.getByRole("tab", { name: /上達中/ }));
    expect(screen.getByRole("tab", { name: /上達中/ })).toBeSelected();

    rerender(sheet(false, "graduated"));
    rerender(sheet(true, "graduated"));

    expectGraduatedSelected();
  });
});

describe("AllPhrasesProgressSheet の上達中が空のときの案内", () => {
  const graduatedSummary = {
    phrase: { id: "g1", name: "卒業したフレーズ" },
    startBpm: 80,
    currentBpm: 160,
    targetBpm: 160,
    progressRatio: 1,
    gainBpm: 80,
    graduatedAt: new Date(2026, 10, 1).toISOString(),
  } as GraduatedPhraseSummary;

  it("卒業済みがあれば「すべて卒業しました」を出し、初回向けの案内は出さない", () => {
    render(
      <AllPhrasesProgressSheet onSelect={jest.fn()}
        onRaiseTarget={jest.fn()}
        visible
        onClose={jest.fn()}
        inProgress={[]}
        graduated={[graduatedSummary]}
        initialKind="active"
      />,
    );

    expect(screen.getByText("上達中のフレーズはありません。すべて卒業しました")).toBeTruthy();
    expect(screen.queryByText(/^練習タブでフレーズを保存すると/)).toBeNull();
  });

  it("フレーズが1本もなければ初回向けの案内のまま", () => {
    render(
      <AllPhrasesProgressSheet onSelect={jest.fn()} onRaiseTarget={jest.fn()} visible onClose={jest.fn()} inProgress={[]} graduated={[]} initialKind="active" />,
    );

    expect(screen.getByText(/^練習タブでフレーズを保存すると/)).toBeTruthy();
  });
});
