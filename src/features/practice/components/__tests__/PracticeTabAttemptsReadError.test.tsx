import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import { clearSharedTodayMenu } from "@/features/practice/hooks/useTodayMenu";
import { getPhraseAttempts } from "@/shared/services/storage";
import { usePracticeStore } from "@/stores/practice";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import { phraseAttemptsQueryKey } from "@/features/practice/api/usePhraseAttempts";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";
import { PracticeTab } from "../PracticeTab";

const PHRASES: PracticePhrase[] = [1, 2, 3, 4, 5].map((n) => ({
  id: `p${n}`,
  videoId: "abc123def45",
  videoTitle: "テスト動画",
  name: `フレーズ${n}`,
  startSec: 10,
  endSec: 20,
  initialBpm: 100,
  targetBpm: 150,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: `2026-09-0${n}T00:00:00.000Z`,
}));

const ATTEMPTS: PhraseAttempt[] = PHRASES.map((phrase) => ({
  id: `a-${phrase.id}`,
  phraseId: phrase.id,
  date: "2026-09-23T10:00:00.000Z",
  bpm: 120,
  result: "ok",
}));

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
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: "light" },
}));
jest.mock("react-native-audio-api", () => ({
  AudioManager: { setAudioSessionOptions: jest.fn() },
  AudioContext: jest.fn().mockImplementation(() => ({
    get currentTime() {
      return Date.now() / 1000;
    },
    close: jest.fn(async () => {}),
  })),
}));
jest.mock("@/features/practice/lib/metronomeClick", () => ({ scheduleClick: jest.fn() }));
jest.mock("@/features/practice/api/useSavePracticePhrase", () => ({
  useSavePracticePhrase: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("@/features/practice/api/useRecordPhraseResult", () => ({
  useRecordPhraseResult: () => ({ mutateAsync: jest.fn(async () => {}) }),
}));
jest.mock("@/features/practice/api/useArchivePracticePhrase", () => ({
  useArchivePracticePhrase: () => ({ mutate: jest.fn() }),
}));
jest.mock("@/features/practice/api/useDeletePracticePhrase", () => ({
  useDeletePracticePhrase: () => ({ mutate: jest.fn() }),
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
jest.mock("../PracticeMenuSheet", () => ({ PracticeMenuSheet: () => null }));
jest.mock("../VideoPlayerCard", () => ({ VideoPlayerCard: () => null }));
jest.mock("../PracticeSeekBar", () => ({ PracticeSeekBar: () => null }));
jest.mock("@/shared/components/molecules/ScreenFrame", () => ({
  ScreenFrame: ({ children }: { children: React.ReactNode }) => children,
}));
const mockStoredPhrases = PHRASES;
jest.mock("@/shared/services/storage", () => ({
  ...jest.requireActual("@/shared/services/storage"),
  getPracticeSessions: jest.fn(async () => []),
  getPhraseAttempts: jest.fn(),
  getPracticePhrases: jest.fn(async () => mockStoredPhrases),
}));

const getPhraseAttemptsMock = getPhraseAttempts as jest.MockedFunction<typeof getPhraseAttempts>;
const initialState = usePracticeStore.getState();
let client: QueryClient;

async function renderPracticeTab() {
  client = createTestQueryClient();
  render(
    <QueryClientProvider client={client}>
      <PracticeTab onOpenAddVideo={jest.fn()} />
    </QueryClientProvider>,
  );
  await screen.findByText("練習の記録を読み込めませんでした");
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 8, 24, 12, 0), doNotFake: ["setImmediate", "nextTick", "queueMicrotask"] });
  usePracticeStore.setState(initialState, true);
  clearSharedTodayMenu();
  getPhraseAttemptsMock.mockReset().mockRejectedValue(new Error("Couldn't read row 0, col 0 from CursorWindow"));
});

afterEach(() => {
  client.clear();
  jest.useRealTimers();
});

describe("PracticeTab: 練習記録の読み出しに失敗し、フレーズは読めているとき", () => {
  it("今日のフレーズ一覧は行もボタンも出さず、読み込みエラーのカードを1つだけ出す", async () => {
    await renderPracticeTab();

    expect(screen.getAllByText("練習の記録を読み込めませんでした")).toHaveLength(1);
    expect(screen.queryByTestId("today-phrases-heading")).toBeNull();
    expect(screen.queryAllByTestId("phrase-menu-row-name")).toHaveLength(0);
    expect(screen.queryByText(/すべてのフレーズ/)).toBeNull();
  });

  it("再読み込みで記録を読めたら、記録を反映した今日の目標BPM（125）で出す", async () => {
    await renderPracticeTab();
    getPhraseAttemptsMock.mockResolvedValue(ATTEMPTS);

    fireEvent.press(screen.getByRole("button", { name: "再読み込み" }));

    const bpmRow = await screen.findByTestId("today-pick-bpm-row");
    expect(bpmRow.props.accessibilityLabel).toBe("前回120BPM、今日の目標125BPM");
    expect(screen.getByTestId("today-phrases-heading")).toBeTruthy();
    expect(screen.getAllByTestId("phrase-menu-row-bpm").length).toBeGreaterThan(0);
  });

  it("戻した練習の途中では、到達BPMが分からない間は「前回」を出さず、読めたら記録から求めた値を出す", async () => {
    await renderPracticeTab();
    act(() => usePracticeStore.getState().startPhrasePractice(PHRASES[0], todayGoalBpm(125)));
    expect(screen.queryByText(/^前回 /)).toBeNull();

    getPhraseAttemptsMock.mockResolvedValue(ATTEMPTS);
    await act(() => client.invalidateQueries({ queryKey: phraseAttemptsQueryKey }));

    expect(await screen.findByText(/^前回 120 ・/)).toBeTruthy();
  });
});
