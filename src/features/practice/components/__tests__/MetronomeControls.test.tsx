import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { colors } from "@/shared/theme";
import { useMetronomeBeatStore } from "@/stores/metronomeBeat";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import { NUMERIC_MAX_FONT_SIZE_MULTIPLIER } from "@/shared/constants/layout";
import { MetronomeControls } from "../MetronomeControls";

function setup(bpm = 120) {
  const onStepBpm = jest.fn();
  render(
    <MetronomeControls
      bpm={bpm}
      enabled={false}
      beatsPerBar={4}
      onChangeBeatsPerBar={jest.fn()}
      onStepBpm={onStepBpm}
      onToggleEnabled={jest.fn()}
    />,
  );
  return { onStepBpm };
}

describe("MetronomeControls の読み上げ", () => {
  it("BPM表示は調整可能な要素で、現在値を「N BPM」として持つ", () => {
    setup(120);
    const tempo = screen.getByRole("adjustable", { name: "メトロノームのテンポ" });
    expect(tempo.props.accessibilityValue).toEqual({
      min: BPM_MIN,
      max: BPM_MAX,
      now: 120,
      text: "120 BPM",
    });
  });

  it("increment で onStepBpm(1)、decrement で onStepBpm(-1) が呼ばれる", () => {
    const { onStepBpm } = setup();
    const tempo = screen.getByRole("adjustable", { name: "メトロノームのテンポ" });

    fireEvent(tempo, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    expect(onStepBpm).toHaveBeenLastCalledWith(1);

    fireEvent(tempo, "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
    expect(onStepBpm).toHaveBeenLastCalledWith(-1);
    expect(onStepBpm).toHaveBeenCalledTimes(2);
  });

  it("−／＋ボタンのラベルに「長押し」を含めず、長押しの説明はヒントに置く", () => {
    setup();
    const dec = screen.getByRole("button", { name: "メトロノームBPMを1下げる" });
    const inc = screen.getByRole("button", { name: "メトロノームBPMを1上げる" });
    for (const button of [dec, inc]) {
      expect(button.props.accessibilityLabel).not.toContain("長押し");
      expect(button.props.accessibilityHint).toContain("長押し");
    }
  });
});

describe("MetronomeControls の文字サイズ拡大", () => {
  it("BPMの数値は文字サイズの拡大に上限を付ける", () => {
    setup(120);
    expect(screen.getByTestId("metronome-bpm-value").props.maxFontSizeMultiplier).toBe(
      NUMERIC_MAX_FONT_SIZE_MULTIPLIER,
    );
  });
});

describe("MetronomeControls の拍インジケータ", () => {
  it("親を描き直さなくても、拍のストアが進むと点灯する拍が移る", () => {
    act(() => useMetronomeBeatStore.getState().setActiveBeat(0));
    render(
      <MetronomeControls bpm={120} enabled beatsPerBar={4} onChangeBeatsPerBar={jest.fn()} onStepBpm={jest.fn()} onToggleEnabled={jest.fn()} />,
    );
    const litDot = () =>
      screen.getAllByTestId(/^metronome-beat-dot-/).findIndex((dot) => {
        const style = Array.isArray(dot.props.style) ? Object.assign({}, ...dot.props.style) : dot.props.style;
        return style.backgroundColor === colors.primary;
      });
    expect(litDot()).toBe(0);

    act(() => useMetronomeBeatStore.getState().setActiveBeat(2));
    expect(litDot()).toBe(2);
  });
});

describe("MetronomeControls の幅320対応", () => {
  function renderWithProgress() {
    render(
      <MetronomeControls
        bpm={115}
        enabled={false}
        beatsPerBar={4}
        onChangeBeatsPerBar={jest.fn()}
        onStepBpm={jest.fn()}
        onToggleEnabled={jest.fn()}
        phraseProgress={{ lastReachedBpm: 110, bpmToGraduate: 105 }}
      />,
    );
  }

  it("ボタンとBPM表示の間を8pt以上あける", () => {
    renderWithProgress();
    expect(screen.getByTestId("metronome-row").props.style.gap).toBeGreaterThanOrEqual(8);
  });

  it("BPM表示の列は縮められるが、伸びて両隣のボタンを押し寄せない", () => {
    renderWithProgress();
    const style = screen.getByTestId("metronome-tempo-column").props.style;
    expect(style.flexShrink).toBe(1);
    expect(style.flex).toBeUndefined();
    expect(style.flexGrow).toBeUndefined();
  });

  it("「前回・卒業まで」の補足は1行に収め、収まらなければ文字を縮める", () => {
    renderWithProgress();
    const progress = screen.getByTestId("metronome-phrase-progress");
    expect(progress.props.numberOfLines).toBe(1);
    expect(progress.props.adjustsFontSizeToFit).toBe(true);
    expect(progress).toHaveTextContent("前回 110 ・ 卒業まであと105");
  });
});

describe("MetronomeControls の拍子", () => {
  it.each([
    [4, 3],
    [3, 2],
    [2, 6],
    [6, 4],
  ] as const)("%s拍のとき拍の点を押すと%s拍になり、読み上げる", (current, next) => {
    const announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const onChange = jest.fn();
    render(
      <MetronomeControls
        bpm={120}
        enabled={false}
        beatsPerBar={current}
        onChangeBeatsPerBar={onChange}
        onStepBpm={jest.fn()}
        onToggleEnabled={jest.fn()}
      />,
    );
    fireEvent.press(screen.getByRole("button", { name: `拍子 ${current}拍、タップで変更` }));

    expect(onChange).toHaveBeenCalledWith(next);
    expect(announceSpy).toHaveBeenCalledWith(`拍子 ${next}拍`);
    announceSpy.mockRestore();
  });
});
