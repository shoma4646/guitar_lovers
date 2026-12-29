import { act, render, screen, within } from "@testing-library/react-native";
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
  usePracticePhrases: () => ({ data: [PHRASE] }),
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
jest.mock("../PracticeSessionBar", () => {
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  return { PracticeSessionBar: () => <View testID="practice-session-bar" /> };
});
let mockFitsOneScreen = true;
jest.mock("@/shared/hooks/useFitsOneScreen", () => ({ useFitsOneScreen: () => mockFitsOneScreen }));
jest.mock("../PhraseResultSheet", () => ({ PhraseResultSheet: () => null }));
jest.mock("../SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));

const initialState = usePracticeStore.getState();

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
  act(() => {
    usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(85));
  });
});

describe("PracticeTab の知らせの位置", () => {
  /** 描画した順に並べたtestID */
  function testIdsInOrder(): string[] {
    return [...JSON.stringify(screen.toJSON()).matchAll(/"testID":"([^"]+)"/g)].map(([, id]) => id);
  }

  it("消えたときに動画と操作ボタンが動かないよう、スクロール領域の後ろ・練習中バーの前に置く", () => {
    act(() => usePracticeStore.setState({ restoredNoticePending: true }));
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    expect(within(screen.getByTestId("practice-overflow-scroll")).queryByTestId("practice-notice")).toBeNull();
    expect(
      testIdsInOrder().filter((id) =>
        ["practice-overflow-scroll", "practice-notice", "practice-session-bar"].includes(id),
      ),
    ).toEqual(["practice-overflow-scroll", "practice-notice", "practice-session-bar"]);
  });
});

describe("PracticeTab の練習中バーの位置", () => {
  it("1画面に収まらないときは上側だけをスクロールさせ、練習中バーはスクロール領域の外に置く", () => {
    mockFitsOneScreen = false;
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    const scroll = screen.getByTestId("practice-overflow-scroll");
    expect(scroll.props.scrollEnabled).toBe(true);
    expect(within(scroll).getByRole("button", { name: "メニューを開く" })).toBeTruthy();
    expect(within(scroll).queryByTestId("practice-session-bar")).toBeNull();
    expect(screen.getByTestId("practice-session-bar")).toBeTruthy();
  });

  it("1画面に収まるときは上側をスクロールさせない", () => {
    mockFitsOneScreen = true;
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    expect(screen.getByTestId("practice-overflow-scroll").props.scrollEnabled).toBe(false);
    expect(screen.getByTestId("practice-session-bar")).toBeTruthy();
  });
});
