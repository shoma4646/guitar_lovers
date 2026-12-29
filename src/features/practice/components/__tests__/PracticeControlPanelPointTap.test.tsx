import { fireEvent, render, screen } from "@testing-library/react-native";
import { PracticeControlPanel } from "../PracticeControlPanel";

jest.mock("../PracticeSeekBar", () => ({ PracticeSeekBar: () => null }));
jest.mock("../MetronomeControls", () => ({ MetronomeControls: () => null }));

function renderPanel(overrides: Partial<React.ComponentProps<typeof PracticeControlPanel>> = {}) {
  const onTapPoint = jest.fn();
  const onSetPoint = jest.fn();
  render(
    <PracticeControlPanel
      abLoop={{ pointA: 10, pointB: 20, enabled: true }}
      isPlayerReady
      currentTimeShared={{ value: 0 } as never}
      duration={120}
      isPlaying={false}
      onTogglePlaying={jest.fn()}
      onPlayFromA={jest.fn()}
      onToggleLoop={jest.fn()}
      onClearLoop={jest.fn()}
      isAtActivePhraseRange={false}
      onTapPoint={onTapPoint}
      onPressInPoint={jest.fn()}
      onSetPoint={onSetPoint}
      onScrubStart={jest.fn()}
      onScrubEnd={jest.fn()}
      onScrubCancel={jest.fn()}
      bookmarkCount={0}
      onAddBookmark={jest.fn()}
      onOpenSavePhrase={jest.fn()}
      hasNoPhrases={false}
      metronomeBpm={100}
      metronomeEnabled={false}
      metronomeBeatsPerBar={4}
      onChangeMetronomeBeatsPerBar={jest.fn()}
      onStepMetronomeBpm={jest.fn()}
      onToggleMetronome={jest.fn()}
      phraseProgress={null}
      {...overrides}
    />,
  );
  return { onTapPoint, onSetPoint };
}

describe("PracticeControlPanel のA点・B点ボタンのタップ", () => {
  it.each(["A", "B"] as const)("設定済みの「%s点」をタップすると、その点を指定して onTapPoint を呼ぶ", (point) => {
    const { onTapPoint, onSetPoint } = renderPanel();

    fireEvent.press(screen.getByLabelText(new RegExp(`^${point}点、`)));

    expect(onTapPoint).toHaveBeenCalledTimes(1);
    expect(onTapPoint).toHaveBeenCalledWith(point);
    expect(onSetPoint).not.toHaveBeenCalled();
  });
});

describe("PracticeControlPanel の再生ボタン", () => {
  it("止まっていれば「再生」、再生中なら「一時停止」と読まれ、押すと切り替えを呼ぶ", () => {
    const onTogglePlaying = jest.fn();
    renderPanel({ onTogglePlaying });
    fireEvent.press(screen.getByRole("button", { name: "再生" }));
    expect(onTogglePlaying).toHaveBeenCalledTimes(1);
    screen.unmount();

    renderPanel({ isPlaying: true });
    expect(screen.getByRole("button", { name: "一時停止" })).toBeTruthy();
  });

  it("「A点から再生」は、A点が無ければ押せない", () => {
    const onPlayFromA = jest.fn();
    renderPanel({ onPlayFromA });
    fireEvent.press(screen.getByRole("button", { name: "A点から再生" }));
    expect(onPlayFromA).toHaveBeenCalledTimes(1);
    screen.unmount();

    renderPanel({ abLoop: { pointA: null, pointB: 20, enabled: false } });
    expect(screen.getByRole("button", { name: "A点から再生" })).toBeDisabled();
  });

  it("プレイヤーの準備ができるまで、どちらも押せない", () => {
    renderPanel({ isPlayerReady: false });
    expect(screen.getByRole("button", { name: "再生" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "A点から再生" })).toBeDisabled();
  });
});
