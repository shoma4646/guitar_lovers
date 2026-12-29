import { act, render } from "@testing-library/react-native";
import { buildTodayMenu } from "@/features/practice/lib/progression";
import { usePracticeStore } from "@/stores/practice";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import { PracticeMenuSheet } from "../PracticeMenuSheet";

const PHRASE: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "テスト動画",
  name: "イントロ",
  startSec: 10,
  endSec: 20,
  initialBpm: 80,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mockPhrases = [PHRASE];
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: mockPhrases }),
}));
const mockAttempts: PhraseAttempt[] = [];
jest.mock("@/features/practice/api/usePhraseAttempts", () => ({
  usePhraseAttempts: () => ({ data: mockAttempts }),
}));
jest.mock("@/features/practice/hooks/usePhraseLongPressActions", () => ({
  usePhraseLongPressActions: () => jest.fn(),
}));
jest.mock("@/features/practice/lib/progression", () => {
  const actual = jest.requireActual<typeof import("@/features/practice/lib/progression")>(
    "@/features/practice/lib/progression",
  );
  return { ...actual, buildTodayMenu: jest.fn(actual.buildTodayMenu) };
});
let mockMetronomeControlsRenders = 0;
jest.mock("../MetronomeControls", () => ({
  MetronomeControls: () => {
    mockMetronomeControlsRenders += 1;
    return null;
  },
}));

function sheet(visible: boolean) {
  return (
    <PracticeMenuSheet
      onEditPhrase={jest.fn()}
      visible={visible}
      onClose={jest.fn()}
      activePhraseId={null}
      onSelectPhrase={jest.fn()}
      metronomeBpm={80}
      metronomeEnabled
      metronomeBeatsPerBar={4}
      onChangeMetronomeBeatsPerBar={jest.fn()}
      onTapTempo={jest.fn()}
      onStepMetronomeBpm={jest.fn()}
      onToggleMetronome={jest.fn()}
      practiceSettings={{ loopGapSec: 0, countsLoops: true }}
      onChangePracticeSettings={jest.fn()}
      isTimerRunning
      onToggleTimer={jest.fn()}
      onSaveSession={jest.fn()}
      isSavingSession={false}
      hasVideo={false}
      bookmarks={[]}
      videoDuration={0}
      onAddBookmark={jest.fn()}
      onRemoveBookmark={jest.fn()}
      onOpenAddVideo={jest.fn()}
      onCloseVideo={jest.fn()}
      onSeekBookmark={jest.fn()}
    />
  );
}

const initialState = usePracticeStore.getState();

beforeEach(() => {
  jest.useFakeTimers({ now: 0 });
  usePracticeStore.setState(initialState, true);
  (buildTodayMenu as jest.Mock).mockClear();
  mockMetronomeControlsRenders = 0;
});

afterEach(() => {
  jest.useRealTimers();
});

describe("PracticeMenuSheet の今日のメニューの計算", () => {
  it("閉じている間は描き直されても今日のメニューを計算しない", () => {
    const { rerender } = render(sheet(false));
    rerender(sheet(false));
    rerender(sheet(false));

    expect(buildTodayMenu).not.toHaveBeenCalled();
  });

  it("開いている間は描き直されても計算し直さない", () => {
    const { rerender, getByText } = render(sheet(true));
    rerender(sheet(true));
    rerender(sheet(true));

    expect(buildTodayMenu).toHaveBeenCalledTimes(1);
    expect(getByText("イントロ")).toBeTruthy();
  });
});

describe("PracticeMenuSheet の練習タイマー計測中の描き直し", () => {
  it("開いている間、経過時間は1秒ごとに進み、ほかの欄は描き直されない", () => {
    usePracticeStore.getState().startPracticeTimer();
    const { getByText } = render(sheet(true));
    const before = mockMetronomeControlsRenders;

    for (const shown of ["00:01", "00:02", "00:03"]) {
      act(() => {
        jest.advanceTimersByTime(1_000);
      });
      expect(getByText(shown)).toBeTruthy();
    }

    expect(before).toBeGreaterThan(0);
    expect(mockMetronomeControlsRenders).toBe(before);
  });
});
