import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";
import { usePracticeStore } from "@/stores/practice";
import type { PracticePhrase } from "@/shared/types/models";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";
import { PracticeScreen } from "../PracticeScreen";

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

jest.mock("@/features/practice/components/MetronomeEngine", () => ({ MetronomeEngine: () => null }));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/shared/components/molecules/ScreenFrame", () => ({
  ScreenFrame: (props: { children: React.ReactNode }) => props.children,
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
// 記録シートを開く依頼を受け取るのは練習サブタブのPracticeTabなので、マウントされたかだけを見る
jest.mock("@/features/practice/components/PracticeTab", () => ({
  PracticeTab: () => {
    const { Text: MockText } = jest.requireActual<typeof import("react-native")>("react-native");
    return <MockText testID="practice-tab">練習</MockText>;
  },
}));
jest.mock("@/features/practice/components/AddVideoSheet", () => ({ AddVideoSheet: () => null }));
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: [PHRASE] }),
}));
jest.mock("@/features/practice/api/usePracticeSettings", () => ({
  usePracticeSettings: () => ({ settings: { loopGapSec: 0, countsLoops: true }, updateSettings: jest.fn() }),
}));
jest.mock("@/features/practice/api/useVideoPresets", () => ({
  useVideoPresets: () => ({
    data: [{ id: "preset-1", videoId: "zyx987wvu65", title: "コードチェンジ練習", category: "chord" }],
  }),
}));
jest.mock("@/features/practice/api/useFavoriteVideos", () => ({
  useFavoriteVideos: () => ({ data: [] }),
}));
jest.mock("@/features/practice/api/useRecentVideos", () => ({
  useRecentVideos: () => ({
    data: [{ videoId: "zyx987wvu65", title: "昨夜の動画", lastWatchedAt: "2026-09-01T00:00:00.000Z" }],
  }),
}));
jest.mock("@/features/practice/api/useEditRecentVideos", () => ({
  useEditRecentVideos: () => ({ mutate: jest.fn() }),
}));
jest.mock("@/features/practice/api/useToggleFavoriteVideo", () => ({
  useToggleFavoriteVideo: () => ({ mutate: jest.fn() }),
}));

const initialState = usePracticeStore.getState();
let alertSpy: jest.SpyInstance;

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

afterEach(() => {
  alertSpy.mockRestore();
});

function pressRecord() {
  const buttons = alertSpy.mock.calls.at(-1)?.[2] as AlertButton[] | undefined;
  const record = buttons?.find((b) => b.text === "記録する");
  if (!record) throw new Error("確認に「記録する」がありません");
  act(() => record.onPress?.());
}

describe.each([
  ["presets", /^コードチェンジ練習を再生/],
  ["favorites", /^昨夜の動画を再生/],
] as const)("PracticeScreen: サブタブ %s から未記録の回数のまま別の動画を開く", (subTab, cardName) => {
  it("「記録する」を選ぶと練習サブタブへ戻り、記録シートを開く依頼を練習タブが受け取れる", () => {
    act(() => {
      const store = usePracticeStore.getState();
      store.startPhrasePractice(PHRASE, todayGoalBpm(85));
      store.incrementCompletedReps();
    });
    act(() => usePracticeStore.setState({ practiceSubTab: subTab }));
    render(<PracticeScreen />);
    expect(screen.queryByTestId("practice-tab")).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: cardName }));
    pressRecord();

    expect(usePracticeStore.getState().practiceSubTab).toBe("practice");
    expect(screen.getByTestId("practice-tab")).toBeTruthy();
    expect(usePracticeStore.getState().resultEntryRequest).toBe("ready");
    expect(usePracticeStore.getState().activePhrasePractice?.completedReps).toBe(1);
  });
});
