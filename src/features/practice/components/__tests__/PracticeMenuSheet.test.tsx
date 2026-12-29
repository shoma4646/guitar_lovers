import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { colors, textStyles } from "@/shared/theme";
import { usePracticeStore } from "@/stores/practice";
import type { Bookmark } from "@/shared/types/models";
import { countNestedVerticalScrolls, isInsideVerticalScroll } from "@/shared/testing/sheetScroll";
import { PracticeMenuSheet } from "../PracticeMenuSheet";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: [] }),
}));
jest.mock("@/features/practice/api/usePhraseAttempts", () => ({
  usePhraseAttempts: () => ({ data: [] }),
}));
jest.mock("@/features/practice/hooks/usePhraseLongPressActions", () => ({
  usePhraseLongPressActions: () => jest.fn(),
}));

const initialState = usePracticeStore.getState();

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
});

function renderSheet(isSavingSession: boolean, overrides: Partial<React.ComponentProps<typeof PracticeMenuSheet>> = {}) {
  return render(
    <PracticeMenuSheet
      visible
      onClose={jest.fn()}
      activePhraseId={null}
      onSelectPhrase={jest.fn()}
      onEditPhrase={jest.fn()}
      metronomeBpm={80}
      metronomeEnabled={false}
      metronomeBeatsPerBar={4}
      onChangeMetronomeBeatsPerBar={jest.fn()}
      onTapTempo={jest.fn()}
      onStepMetronomeBpm={jest.fn()}
      onToggleMetronome={jest.fn()}
      practiceSettings={{ loopGapSec: 0, countsLoops: true }}
      onChangePracticeSettings={jest.fn()}
      isTimerRunning={false}
      onToggleTimer={jest.fn()}
      onSaveSession={jest.fn()}
      isSavingSession={isSavingSession}
      hasVideo={false}
      bookmarks={[]}
      videoDuration={0}
      onAddBookmark={jest.fn()}
      onRemoveBookmark={jest.fn()}
      onOpenAddVideo={jest.fn()}
      onCloseVideo={jest.fn()}
      onSeekBookmark={jest.fn()}
      {...overrides}
    />,
  );
}

describe("PracticeMenuSheet の記録ボタン", () => {
  it("保存中は「記録」ボタンが disabled になる", () => {
    renderSheet(true);
    expect(screen.getByRole("button", { name: "記録" })).toBeDisabled();
  });

  it("計測した時間が0秒の間は押せず、1秒以上あれば押せる", () => {
    renderSheet(false);
    expect(screen.getByRole("button", { name: "記録" })).toBeDisabled();

    act(() => usePracticeStore.setState({ elapsedMs: 1000 }));
    expect(screen.getByRole("button", { name: "記録" })).toBeEnabled();
  });

  it("保存中は、計測した時間があっても押せない", () => {
    usePracticeStore.setState({ elapsedMs: 1000 });
    renderSheet(true);
    expect(screen.getByRole("button", { name: "記録" })).toBeDisabled();
  });
});

describe("PracticeMenuSheet の開始ボタンの形", () => {
  const circle = { width: 44, height: 44, borderRadius: 22 };

  it.each([
    [false, "タイマーを計測開始", colors.surfaceContainer],
    [true, "タイマーを一時停止", colors.primary],
  ])("タイマーの計測中が%sのとき、44ptの丸で色が状態を表す", (isTimerRunning, name, backgroundColor) => {
    renderSheet(false, { isTimerRunning });
    expect(screen.getByRole("button", { name })).toHaveStyle({ ...circle, backgroundColor });
  });

  it.each([
    [false, colors.surfaceContainer],
    [true, colors.primary],
  ])("メトロノームも同じ形と色にする（動作中が%s）", (metronomeEnabled, backgroundColor) => {
    renderSheet(false, { metronomeEnabled });
    const toggle = screen.getByRole("switch", { name: "メトロノームの開始・停止" });
    expect(toggle).toHaveStyle({ ...circle, backgroundColor });
    expect(toggle.props.accessibilityState.checked).toBe(metronomeEnabled);
  });
});

describe("PracticeMenuSheet のブックマーク", () => {
  const bookmark: Bookmark = {
    id: "bm1",
    time: 83,
    label: "ブックマーク 1",
    createdAt: "2026-10-01T00:00:00.000Z",
  };

  function setupBookmarks() {
    const onSeekBookmark = jest.fn();
    const onRemoveBookmark = jest.fn();
    const onClose = jest.fn();
    renderSheet(false, { hasVideo: true, bookmarks: [bookmark], onSeekBookmark, onRemoveBookmark, onClose });
    return { onSeekBookmark, onRemoveBookmark, onClose };
  }

  it("行を押すとその位置へ移動し、シートを閉じる", () => {
    const { onSeekBookmark, onRemoveBookmark, onClose } = setupBookmarks();

    fireEvent.press(screen.getByRole("button", { name: /1分23秒へ移動/ }));

    expect(onSeekBookmark).toHaveBeenCalledTimes(1);
    expect(onSeekBookmark).toHaveBeenCalledWith(83);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onRemoveBookmark).not.toHaveBeenCalled();
  });

  it("×を押したときは削除だけが呼ばれ、移動しない", () => {
    const { onSeekBookmark, onRemoveBookmark, onClose } = setupBookmarks();

    fireEvent.press(screen.getByRole("button", { name: "ブックマーク 1（1分23秒）を削除" }));

    expect(onRemoveBookmark).toHaveBeenCalledWith("bm1");
    expect(onSeekBookmark).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("1時間以上の動画では、1時間未満のブックマークも時の桁付きで表示し、読み上げは「分秒」で渡す", () => {
    renderSheet(false, { hasVideo: true, bookmarks: [{ ...bookmark, label: undefined }], videoDuration: 4500 });
    expect(screen.getAllByText("0:01:23")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "1分23秒、1分23秒へ移動" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "1分23秒（1分23秒）を削除" })).toBeTruthy();
  });

  it("移動・削除の読み上げ名は時刻と読まれないよう「分秒」で渡し、表示は mm:ss のまま", () => {
    renderSheet(false, { hasVideo: true, bookmarks: [{ ...bookmark, time: 150 }] });

    expect(screen.getByText("02:30")).toBeTruthy();
    const labels = [
      screen.getByRole("button", { name: "ブックマーク 1、2分30秒へ移動" }),
      screen.getByRole("button", { name: "ブックマーク 1（2分30秒）を削除" }),
    ].map((el) => el.props.accessibilityLabel as string);
    for (const label of labels) expect(label).not.toContain(":");
  });

  it("練習タイマーは60分を超えると時:分:秒で表示する", () => {
    usePracticeStore.setState({ elapsedMs: 4_500_000 });
    renderSheet(false);
    expect(screen.getByText("1:15:00")).toBeTruthy();
  });

  it.each([
    [192, "練習タイマー 3分12秒", "03:12"],
    [3725, "練習タイマー 1時間2分5秒", "1:02:05"],
  ])("練習タイマー %i 秒の読み上げ名は「%s」で、表示は %s のまま", (seconds, spoken, shown) => {
    usePracticeStore.setState({ elapsedMs: seconds * 1000 });
    renderSheet(false);

    const timer = screen.getByText(shown);
    expect(timer.props.accessibilityLabel).toBe(spoken);
    expect(timer.props.accessibilityLabel).not.toContain(":");
  });

  it("行のタップ領域の高さは44以上", () => {
    setupBookmarks();
    const row = screen.getByRole("button", { name: /1分23秒へ移動/ });
    expect(row).toHaveStyle({ height: 44 });
  });
});

describe("PracticeMenuSheet のスクロール領域", () => {
  it("固定の高さ上限を持たず、シートの残りの高さに合わせて縮む", () => {
    renderSheet(false);
    const scroll = StyleSheet.flatten(screen.getByTestId("practice-menu-scroll").props.style);
    expect(scroll.maxHeight).toBeUndefined();
    expect(scroll.flexShrink).toBe(1);
  });
});

describe("PracticeMenuSheet の見出し", () => {
  it("シートのタイトルと5つのセクション名だけが見出しとして読まれる", () => {
    renderSheet(false, { hasVideo: true });

    expect(screen.getByRole("header", { name: "メトロノーム" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "練習タイマー" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "ABループ" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "今日のメニュー" })).toBeTruthy();
    expect(screen.getByRole("header", { name: /^ブックマーク/ })).toBeTruthy();
    expect(screen.getAllByRole("header")).toHaveLength(6);
    const { fontSize, fontWeight, letterSpacing } = textStyles.labelSm;
    for (const label of screen.getAllByRole("header").filter((h) => h.props.children !== "メニューと道具")) {
      expect(label).toHaveStyle({ fontSize, fontWeight, letterSpacing });
    }
  });
});

describe("PracticeMenuSheet のスクロール", () => {
  it("中身は自前のスクロール1つの中に描き、シートのスクロールと二重にしない", () => {
    renderSheet(false);

    expect(isInsideVerticalScroll(screen.getByRole("button", { name: "記録" }))).toBe(true);
    expect(countNestedVerticalScrolls()).toBe(0);
  });
});

describe("PracticeMenuSheet のABループの設定", () => {
  it("休みの秒数は選択中の値が読み上げで分かり、選ぶと秒数だけを変える", () => {
    const onChangePracticeSettings = jest.fn();
    renderSheet(false, { practiceSettings: { loopGapSec: 1, countsLoops: true }, onChangePracticeSettings });

    expect(screen.getByRole("radio", { name: "1秒" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "なし" })).not.toBeChecked();
    fireEvent.press(screen.getByRole("radio", { name: "3秒" }));

    expect(onChangePracticeSettings).toHaveBeenCalledWith({ loopGapSec: 3 });
  });

  it("1周ごとに数えるかを切り替えられる", () => {
    const onChangePracticeSettings = jest.fn();
    renderSheet(false, { onChangePracticeSettings });
    const toggle = screen.getByRole("switch", { name: "1周弾いたら回数を1増やす" });
    expect(toggle).toBeChecked();

    fireEvent.press(toggle);

    expect(onChangePracticeSettings).toHaveBeenCalledWith({ countsLoops: false });
  });
});
