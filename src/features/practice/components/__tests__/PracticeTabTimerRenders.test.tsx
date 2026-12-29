import { act, render, screen } from "@testing-library/react-native";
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
  useRecordPhraseResult: () => ({ mutateAsync: jest.fn(async () => {}) }),
}));
const mockAttempts: never[] = [];
jest.mock("@/features/practice/api/usePhraseAttempts", () => ({
  usePhraseAttempts: () => ({ data: mockAttempts }),
}));
const mockPhrases = [PHRASE];
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: mockPhrases }),
}));
const mockPresets: never[] = [];
jest.mock("@/features/practice/api/usePracticeSettings", () => ({
  usePracticeSettings: () => ({ settings: { loopGapSec: 0, countsLoops: true }, updateSettings: jest.fn() }),
}));
jest.mock("@/features/practice/api/useVideoPresets", () => ({
  useVideoPresets: () => ({ data: mockPresets }),
}));
jest.mock("@/features/reminder/hooks/useReminderPermissionPrompt", () => ({
  useReminderPermissionPrompt: () => jest.fn(),
}));
jest.mock("@/features/practice/hooks/useSaveTimerSession", () => ({
  useSaveTimerSession: () => ({ saveTimerSession: jest.fn(), isSaving: false }),
}));
jest.mock("@/features/practice/hooks/useCloseVideo", () => ({ useCloseVideo: () => jest.fn() }));
jest.mock("@/features/practice/hooks/usePausePlayerOnBlur", () => ({ usePausePlayerOnBlur: () => () => false }));
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => ({ useKeepAwakeWhileFocused: () => {} }));

const mockRenders: Record<string, number> = {};
function mockCounted(name: string) {
  return {
    [name]: () => {
      mockRenders[name] = (mockRenders[name] ?? 0) + 1;
      return null;
    },
  };
}
jest.mock("../VideoPlayerCard", () => ({ VideoPlayerCard: () => null }));
jest.mock("../PlaybackRateChips", () => mockCounted("PlaybackRateChips"));
jest.mock("../PracticeControlPanel", () => mockCounted("PracticeControlPanel"));
jest.mock("../PracticeSessionBar", () => mockCounted("PracticeSessionBar"));
jest.mock("../PhraseResultSheet", () => mockCounted("PhraseResultSheet"));
jest.mock("../SavePhraseSheet", () => mockCounted("SavePhraseSheet"));
jest.mock("../PracticeMenuSheet", () => mockCounted("PracticeMenuSheet"));
jest.mock("../TodayPickCard", () => mockCounted("TodayPickCard"));
jest.mock("../AllPhrasesSheet", () => mockCounted("AllPhrasesSheet"));
jest.mock("../TodayPhraseRows", () => mockCounted("TodayPhraseRows"));

const initialState = usePracticeStore.getState();

beforeEach(() => {
  jest.useFakeTimers({ now: 0 });
  usePracticeStore.setState(initialState, true);
  for (const name of Object.keys(mockRenders)) delete mockRenders[name];
});

afterEach(() => {
  jest.useRealTimers();
});

async function renderTab() {
  render(<PracticeTab onOpenAddVideo={jest.fn()} />);
  await act(async () => {});
}

function advanceOneSecondTenTimes() {
  for (let i = 0; i < 10; i++) {
    act(() => {
      jest.advanceTimersByTime(1_000);
    });
  }
}

describe("PracticeTab の練習タイマー計測中の描き直し", () => {
  it("動画を開いた後は、タイマーが10秒進んでもヘッダーの時刻だけが変わり、直下の部品は描き直されない", async () => {
    act(() => {
      usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(85));
      usePracticeStore.getState().startPracticeTimer();
    });
    await renderTab();
    const before = { ...mockRenders };
    expect(Object.keys(before).sort()).toEqual([
      "PhraseResultSheet",
      "PlaybackRateChips",
      "PracticeControlPanel",
      "PracticeMenuSheet",
      "PracticeSessionBar",
      "SavePhraseSheet",
    ]);
    expect(screen.getByText("00:00")).toBeTruthy();

    advanceOneSecondTenTimes();

    expect(screen.getByText("00:10")).toBeTruthy();
    expect(mockRenders).toEqual(before);
  });

  it("動画を開く前は、タイマーが10秒進んでも今日の1本・今日のフレーズ一覧・メニューシートは描き直されない", async () => {
    act(() => {
      usePracticeStore.getState().startPracticeTimer();
    });
    await renderTab();
    const before = { ...mockRenders };
    expect(Object.keys(before).sort()).toEqual([
      "AllPhrasesSheet",
      "PracticeMenuSheet",
      "TodayPhraseRows",
      "TodayPickCard",
    ]);

    advanceOneSecondTenTimes();

    expect(mockRenders).toEqual(before);
  });
});
