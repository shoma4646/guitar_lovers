import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { colors } from "@/shared/theme";
import type { ABLoop } from "@/shared/types/models";
import { MIN_TOUCH_TARGET, minTouchTargetSize } from "@/shared/testing/touchTarget";
import { PracticeControlPanel } from "../PracticeControlPanel";

// 保存ボタン周りだけを見るため、Reanimated を使う子は描画しない
jest.mock("../PracticeSeekBar", () => ({ PracticeSeekBar: () => null }));
jest.mock("../MetronomeControls", () => ({ MetronomeControls: () => null }));

const VALID_LOOP: ABLoop = { pointA: 10, pointB: 20, enabled: true };

function renderPanel({
  abLoop,
  hasNoPhrases,
  isAtActivePhraseRange = false,
  onToggleLoop = jest.fn(),
  duration = 120,
  isPlayerReady = true,
  compact,
}: {
  abLoop: ABLoop;
  hasNoPhrases: boolean;
  duration?: number;
  isPlayerReady?: boolean;
  compact?: boolean;
  isAtActivePhraseRange?: boolean;
  onToggleLoop?: () => void;
}) {
  const onOpenSavePhrase = jest.fn();
  const onSetPoint = jest.fn();
  const onAddBookmark = jest.fn();
  render(
    <PracticeControlPanel
      abLoop={abLoop}
      compact={compact}
      isPlayerReady={isPlayerReady}
      currentTimeShared={{ value: 0 } as never}
      duration={duration}
      isPlaying={false}
      onTogglePlaying={jest.fn()}
      onPlayFromA={jest.fn()}
      onToggleLoop={onToggleLoop}
      onClearLoop={jest.fn()}
      isAtActivePhraseRange={isAtActivePhraseRange}
      onTapPoint={jest.fn()}
      onPressInPoint={jest.fn()}
      onSetPoint={onSetPoint}
      onScrubStart={jest.fn()}
      onScrubEnd={jest.fn()}
      onScrubCancel={jest.fn()}
      bookmarkCount={0}
      onAddBookmark={onAddBookmark}
      onOpenSavePhrase={onOpenSavePhrase}
      hasNoPhrases={hasNoPhrases}
      metronomeBpm={100}
      metronomeEnabled={false}
      metronomeBeatsPerBar={4}
      onChangeMetronomeBeatsPerBar={jest.fn()}
      onStepMetronomeBpm={jest.fn()}
      onToggleMetronome={jest.fn()}
      phraseProgress={null}
    />,
  );
  return { onOpenSavePhrase, onSetPoint, onAddBookmark };
}

describe("PracticeControlPanel の「フレーズとして保存」の文字ラベル", () => {
  it("フレーズ0本でA/Bが有効な区間なら文字を出し、押すと保存シートを開く", () => {
    const { onOpenSavePhrase } = renderPanel({ abLoop: VALID_LOOP, hasNoPhrases: true });
    fireEvent.press(screen.getByText("フレーズとして保存"));
    expect(onOpenSavePhrase).toHaveBeenCalledTimes(1);
  });

  it("文字ラベルのボタンは縦横44pt以上で、文字は13ptの太字のまま", () => {
    renderPanel({ abLoop: VALID_LOOP, hasNoPhrases: true });

    const size = minTouchTargetSize(screen.getByRole("button", { name: "この区間をフレーズとして保存" }));
    expect(size.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(size.width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(StyleSheet.flatten(screen.getByText("フレーズとして保存").props.style)).toMatchObject({
      fontSize: 13,
      fontWeight: "700",
    });
  });

  it("文字ラベルのタップ領域は上下のボタン列へはみ出さない（hitSlopを使わない）", () => {
    renderPanel({ abLoop: VALID_LOOP, hasNoPhrases: true });

    expect(screen.getByRole("button", { name: "この区間をフレーズとして保存" }).props.hitSlop).toBeUndefined();
  });

  it("フレーズが1本以上あるときは出さない", () => {
    renderPanel({ abLoop: VALID_LOOP, hasNoPhrases: false });
    expect(screen.queryByText("フレーズとして保存")).toBeNull();
  });

  it("フレーズ0本でもA/Bが有効な区間でなければ出さない", () => {
    renderPanel({ abLoop: { pointA: 10, pointB: null, enabled: false }, hasNoPhrases: true });
    expect(screen.queryByText("フレーズとして保存")).toBeNull();
  });
});

describe("PracticeControlPanel のABループ解除ボタン", () => {
  it("練習中フレーズの区間のままのときは「ABループを解除」を描画しない", () => {
    renderPanel({ abLoop: VALID_LOOP, hasNoPhrases: false, isAtActivePhraseRange: true });
    expect(screen.queryByRole("button", { name: "ABループを解除" })).toBeNull();
  });

  it("区間をフレーズから変えた後や、フレーズ練習中でないときは描画する", () => {
    renderPanel({ abLoop: VALID_LOOP, hasNoPhrases: false, isAtActivePhraseRange: false });
    expect(screen.getByRole("button", { name: "ABループを解除" })).toBeTruthy();
  });

  it("解除ボタンとスイッチの押せる範囲が重ならない（間隔8pt以上）", () => {
    renderPanel({ abLoop: VALID_LOOP, hasNoPhrases: false });
    const gap = StyleSheet.flatten(screen.getByTestId("ab-loop-header-actions").props.style).gap as number;
    const hitSlop = screen.getByRole("switch", { name: "ABループの有効・無効" }).props.hitSlop as {
      left?: number;
    };
    expect(gap - (hitSlop.left ?? 0)).toBeGreaterThanOrEqual(8);
  });
});

describe("PracticeControlPanel の見出し", () => {
  it("「ABループ」は見出しとして読まれる", () => {
    renderPanel({ abLoop: VALID_LOOP, hasNoPhrases: false });

    expect(screen.getByRole("header", { name: "ABループ" })).toBeTruthy();
    expect(screen.getAllByRole("header")).toHaveLength(1);
  });
});

describe("PracticeControlPanel のABループスイッチ", () => {
  it.each([
    [false, colors.outline],
    [true, colors.primary],
  ])("enabled=%s のトラックは共通トグルの色（%s）で、つまみは白", (enabled, trackColor) => {
    renderPanel({ abLoop: { ...VALID_LOOP, enabled }, hasNoPhrases: false });
    const toggle = screen.getByRole("switch", { name: "ABループの有効・無効" });
    expect(StyleSheet.flatten(toggle.props.style).backgroundColor).toBe(trackColor);
    const thumb = within(toggle).getByTestId("toggle-thumb");
    expect(StyleSheet.flatten(thumb.props.style).backgroundColor).toBe(colors.surfaceContainerLowest);
  });

  it("押すと onToggleLoop を呼ぶ", () => {
    const onToggleLoop = jest.fn();
    renderPanel({ abLoop: VALID_LOOP, hasNoPhrases: false, onToggleLoop });
    fireEvent.press(screen.getByRole("switch", { name: "ABループの有効・無効" }));
    expect(onToggleLoop).toHaveBeenCalledTimes(1);
  });

  it("区間が有効でなければ押せない", () => {
    const onToggleLoop = jest.fn();
    renderPanel({ abLoop: { pointA: 10, pointB: null, enabled: false }, hasNoPhrases: false, onToggleLoop });
    const toggle = screen.getByRole("switch", { name: "ABループの有効・無効" });
    fireEvent.press(toggle);
    expect(onToggleLoop).not.toHaveBeenCalled();
    expect(toggle.props.accessibilityState).toMatchObject({ disabled: true });
  });
});

describe("PracticeControlPanel のA/Bボタンの時刻表示", () => {
  it("1時間未満の動画では mm:ss で表示する", () => {
    renderPanel({ abLoop: VALID_LOOP, hasNoPhrases: false });
    expect(screen.getByText("A 00:10")).toBeTruthy();
    expect(screen.getByRole("button", { name: "A点、10秒へ移動" })).toBeTruthy();
  });

  it("1時間以上の動画では、1時間未満の点も時の桁付きで揃え、読み上げは「時間分秒」で渡す", () => {
    renderPanel({ abLoop: { pointA: 485, pointB: 4210, enabled: true }, hasNoPhrases: false, duration: 4500 });
    expect(screen.getByText("A 0:08:05")).toBeTruthy();
    expect(screen.getByText("B 1:10:10")).toBeTruthy();
    expect(screen.getByRole("button", { name: "A点、8分5秒へ移動" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "B点、1時間10分10秒へ移動" })).toBeTruthy();
  });

  it("A点が65秒なら読み上げ名は「A点、1分5秒へ移動」で、時刻と読まれる「:」を含まない", () => {
    renderPanel({ abLoop: { pointA: 65, pointB: 80, enabled: true }, hasNoPhrases: false });
    expect(screen.getByText("A 01:05")).toBeTruthy();
    const button = screen.getByRole("button", { name: "A点、1分5秒へ移動" });
    expect(button.props.accessibilityLabel).not.toContain(":");
  });

  it("動画の長さが未取得（0）でも、点が1時間以上なら時の桁付きで揃える", () => {
    renderPanel({ abLoop: { pointA: 485, pointB: 4210, enabled: true }, hasNoPhrases: false, duration: 0 });
    expect(screen.getByText("A 0:08:05")).toBeTruthy();
  });
});

describe("PracticeControlPanel の詰めた表示", () => {
  it("行の間隔は詰めても、スイッチの下はシークバーまで今までと同じ8pt空ける", () => {
    renderPanel({ abLoop: VALID_LOOP, hasNoPhrases: false, compact: true });
    const header = screen.getByTestId("ab-loop-header");
    const card = StyleSheet.flatten(header.parent?.parent?.props.style);

    expect(card).toMatchObject({ gap: 4 });
    expect(StyleSheet.flatten(header.props.style).marginBottom).toBe(4);
  });
});

describe("PracticeControlPanel のA/Bの操作の案内", () => {
  const GUIDE = /タップでその位置へ移動（未設定なら/;

  it("A点・B点が決まっていれば画面の案内文は出さず、読み上げのヒントで同じ操作を伝える", () => {
    renderPanel({ abLoop: VALID_LOOP, hasNoPhrases: false });

    expect(screen.queryByText(GUIDE)).toBeNull();
    for (const name of ["A点、10秒へ移動", "B点、20秒へ移動"]) {
      expect(screen.getByRole("button", { name }).props.accessibilityHint).toBe(
        "タップでその位置へ移動。長押しで現在位置に設定し直す",
      );
    }
  });

  it("どちらかが未設定なら案内文を出す", () => {
    renderPanel({ abLoop: { pointA: 10, pointB: null, enabled: false }, hasNoPhrases: false });

    expect(screen.getByText(GUIDE)).toBeTruthy();
  });
});

describe("PracticeControlPanel のプレイヤー準備前", () => {
  it("A点・B点・ブックマーク・保存のボタンを無効にし、押しても何も呼ばない", () => {
    const { onOpenSavePhrase, onSetPoint, onAddBookmark } = renderPanel({
      abLoop: { pointA: null, pointB: null, enabled: false },
      hasNoPhrases: false,
      isPlayerReady: false,
    });
    const buttons = [
      screen.getByRole("button", { name: "A点、未設定" }),
      screen.getByRole("button", { name: "B点、未設定" }),
      screen.getByRole("button", { name: /^ブックマークを追加/ }),
      screen.getByRole("button", { name: "この区間を新しいフレーズにする" }),
    ];

    for (const button of buttons) {
      expect(button.props.accessibilityState).toMatchObject({ disabled: true });
      fireEvent.press(button);
      fireEvent(button, "longPress");
    }

    expect(onSetPoint).not.toHaveBeenCalled();
    expect(onAddBookmark).not.toHaveBeenCalled();
    expect(onOpenSavePhrase).not.toHaveBeenCalled();
  });

  it("区間が有効でも準備前は保存の文字ラベルを押せない", () => {
    const { onOpenSavePhrase } = renderPanel({ abLoop: VALID_LOOP, hasNoPhrases: true, isPlayerReady: false });

    fireEvent.press(screen.getByRole("button", { name: "この区間をフレーズとして保存" }));

    expect(onOpenSavePhrase).not.toHaveBeenCalled();
  });

  it("準備ができたら、未設定のA点を押すとその場の再生位置で設定を求める", () => {
    const { onSetPoint, onAddBookmark } = renderPanel({
      abLoop: { pointA: null, pointB: null, enabled: false },
      hasNoPhrases: false,
    });

    fireEvent.press(screen.getByRole("button", { name: "A点、未設定" }));
    fireEvent.press(screen.getByRole("button", { name: /^ブックマークを追加/ }));

    expect(onSetPoint).toHaveBeenCalledWith("A", "now");
    expect(onAddBookmark).toHaveBeenCalledTimes(1);
  });
});
