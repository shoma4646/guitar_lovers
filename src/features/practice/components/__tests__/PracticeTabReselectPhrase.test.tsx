import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert } from "react-native";
import { usePracticeStore } from "@/stores/practice";
import type { PracticePhrase } from "@/shared/types/models";
import { PracticeTab } from "../PracticeTab";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";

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
const MOCK_OTHER_VIDEO_PHRASE: PracticePhrase = { ...PHRASE, id: "p2", videoId: "zyx987wvu65", name: "別の動画のソロ" };

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: () => {} }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("@/features/practice/api/useSavePracticePhrase", () => ({
  useSavePracticePhrase: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("@/features/practice/api/useRecordPhraseResult", () => ({
  useRecordPhraseResult: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("@/features/practice/api/usePhraseAttempts", () => ({
  usePhraseAttempts: () => ({ data: [] }),
}));
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: [PHRASE, MOCK_OTHER_VIDEO_PHRASE] }),
}));
jest.mock("@/features/practice/api/usePracticeSettings", () => ({
  usePracticeSettings: () => ({ settings: { loopGapSec: 0, countsLoops: true }, updateSettings: jest.fn() }),
}));
jest.mock("@/features/practice/api/useVideoPresets", () => ({
  useVideoPresets: () => ({ data: [] }),
}));
jest.mock("@/features/reminder/hooks/useReminderPermissionPrompt", () => ({
  useReminderPermissionPrompt: () => jest.fn(),
}));
jest.mock("@/features/practice/hooks/usePhraseLongPressActions", () => ({
  usePhraseLongPressActions: () => jest.fn(),
}));
jest.mock("@/features/practice/hooks/useSaveTimerSession", () => ({
  useSaveTimerSession: () => ({ saveTimerSession: jest.fn(), isSaving: false }),
}));
jest.mock("@/features/practice/hooks/useCloseVideo", () => ({ useCloseVideo: () => jest.fn() }));
jest.mock("@/features/practice/hooks/usePausePlayerOnBlur", () => ({ usePausePlayerOnBlur: () => () => false }));
jest.mock("@/features/practice/hooks/useMetronomeSettings", () => ({
  useMetronomeSettings: () => ({ bpm: 85, enabled: false, beatsPerBar: 4 }),
}));
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => ({ useKeepAwakeWhileFocused: () => {} }));
jest.mock("../VideoPlayerCard", () => ({ VideoPlayerCard: () => null }));
jest.mock("../PracticeControlPanel", () => ({ PracticeControlPanel: () => null }));
jest.mock("../PracticeSessionBar", () => ({ PracticeSessionBar: () => null }));
jest.mock("../PhraseResultSheet", () => ({ PhraseResultSheet: () => null }));
jest.mock("../SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));

const initialState = usePracticeStore.getState();

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
});

describe("PracticeTab で練習中のフレーズを選び直す", () => {
  it("☰メニューから同じフレーズを押しても、回数と開始時刻は残り、区間だけ戻る", () => {
    const alertSpy = jest.spyOn(Alert, "alert");
    const store = usePracticeStore.getState();
    act(() => {
      store.startPhrasePractice(PHRASE, todayGoalBpm(85));
      store.incrementCompletedReps();
      store.incrementCompletedReps();
      store.clearABLoop();
    });
    const startedAt = usePracticeStore.getState().activePhrasePractice?.startedAt;

    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    fireEvent.press(screen.getByRole("button", { name: "メニューを開く" }));
    fireEvent.press(screen.getByRole("button", { name: /^イントロ、前回/ }));

    const state = usePracticeStore.getState();
    expect(state.activePhrasePractice?.completedReps).toBe(2);
    expect(state.activePhrasePractice?.startedAt).toBe(startedAt);
    expect(state.abLoop).toEqual({ pointA: 10, pointB: 20, enabled: true });
    expect(alertSpy).not.toHaveBeenCalled();
  });
});

describe("開いている動画の保存済みフレーズ", () => {
  const START_LABEL = "イントロを練習、今日の目標80 BPM";

  it("自分で動画を開いたときは、その動画のフレーズだけを今日の目標とともに出し、押すと練習が始まって行が消える", () => {
    usePracticeStore.getState().loadVideo(PHRASE.videoId, PHRASE.videoTitle);
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    expect(usePracticeStore.getState().activePhrasePractice).toBeNull();
    expect(screen.getByText("この動画の保存済みフレーズ（1本）")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^別の動画のソロを練習/ })).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: START_LABEL }));

    const state = usePracticeStore.getState();
    expect(state.activePhrasePractice).toMatchObject({ phrase: { id: "p1" }, goalBpm: 80 });
    expect(state.abLoop).toEqual({ pointA: 10, pointB: 20, enabled: true });
    expect(screen.queryByTestId("video-phrase-shortcuts")).toBeNull();
  });

  it("保存済みフレーズの無い動画では何も出さない", () => {
    usePracticeStore.getState().loadVideo("aaaaaaaaaaa", "別の動画");
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    expect(screen.queryByTestId("video-phrase-shortcuts")).toBeNull();
  });
});
