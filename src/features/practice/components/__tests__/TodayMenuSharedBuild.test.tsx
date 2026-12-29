import { act, render, screen } from "@testing-library/react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import { phraseAttemptsQueryKey } from "@/features/practice/api/usePhraseAttempts";
import { practicePhrasesQueryKey } from "@/features/practice/api/usePracticePhrases";
import { clearSharedTodayMenu } from "@/features/practice/hooks/useTodayMenu";
import { ProgressScreen } from "@/features/progress/screens/ProgressScreen";
import { buildTodayMenu } from "@/features/practice/lib/progression";
import { usePracticeStore } from "@/stores/practice";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import { PracticeTab } from "../PracticeTab";

const PHRASES: PracticePhrase[] = [1, 2, 3, 4, 5].map((n) => ({
  id: `p${n}`,
  videoId: "abc123def45",
  videoTitle: "テスト動画",
  name: `フレーズ${n}`,
  startSec: 10,
  endSec: 20,
  initialBpm: 80,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: `2026-09-0${n}T00:00:00.000Z`,
}));

jest.mock("@/features/practice/lib/progression", () => {
  const actual = jest.requireActual<typeof import("@/features/practice/lib/progression")>(
    "@/features/practice/lib/progression",
  );
  return { ...actual, buildTodayMenu: jest.fn(actual.buildTodayMenu) };
});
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
jest.mock("@/shared/components/molecules/ScreenFrame", () => ({
  ScreenFrame: ({ children }: { children: React.ReactNode }) => children,
}));
const mockStoredPhrases = PHRASES;
jest.mock("@/shared/services/storage", () => ({
  ...jest.requireActual("@/shared/services/storage"),
  getPracticeSessions: jest.fn(async () => []),
  getPhraseAttempts: jest.fn(async () => []),
  getPracticePhrases: jest.fn(async () => mockStoredPhrases),
}));

const buildTodayMenuMock = buildTodayMenu as jest.MockedFunction<typeof buildTodayMenu>;
const initialState = usePracticeStore.getState();
let client: QueryClient;

function attempt(id: string): PhraseAttempt {
  return { id, phraseId: "p1", date: "2026-09-23T10:00:00.000Z", bpm: 85, result: "ok" };
}

async function renderScreens({ withProgress }: { withProgress: boolean }) {
  client = createTestQueryClient();
  render(
    <QueryClientProvider client={client}>
      <PracticeTab onOpenAddVideo={jest.fn()} />
      {withProgress ? <ProgressScreen /> : null}
    </QueryClientProvider>,
  );
  await screen.findByTestId("today-pick-card");
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 8, 24, 12, 0), doNotFake: ["setImmediate", "nextTick", "queueMicrotask"] });
  usePracticeStore.setState(initialState, true);
  clearSharedTodayMenu();
  buildTodayMenuMock.mockClear();
});

afterEach(() => {
  client.clear();
  jest.useRealTimers();
});

describe("今日のメニューを部品をまたいで1回だけ組み立てる", () => {
  it("動画を開く前の練習画面を初めて描くと、今日のメニューの組み立ては1回", async () => {
    await renderScreens({ withProgress: false });

    expect(buildTodayMenuMock).toHaveBeenCalledTimes(1);
  });

  it("練習記録の配列が新しい参照に変わっても、組み立ては1回", async () => {
    await renderScreens({ withProgress: false });
    buildTodayMenuMock.mockClear();

    act(() => {
      client.setQueryData(phraseAttemptsQueryKey, [attempt("a1")]);
      jest.advanceTimersByTime(0);
    });

    expect(buildTodayMenuMock).toHaveBeenCalledTimes(1);
  });

  it("進捗画面と同時に描いていても、記録の差し替えで組み立ては1回", async () => {
    await renderScreens({ withProgress: true });
    buildTodayMenuMock.mockClear();

    act(() => {
      client.setQueryData(phraseAttemptsQueryKey, [attempt("a1")]);
      jest.advanceTimersByTime(0);
    });

    expect(buildTodayMenuMock).toHaveBeenCalledTimes(1);
  });

  it("フレーズ一覧だけが新しい参照になっても組み直し、古いメニューを残さない", async () => {
    await renderScreens({ withProgress: false });
    buildTodayMenuMock.mockClear();
    const renamed = PHRASES.map((p) => (p.id === "p1" ? { ...p, name: "名前を変えたフレーズ" } : p));

    act(() => {
      client.setQueryData(practicePhrasesQueryKey, renamed);
      jest.advanceTimersByTime(0);
    });

    expect(buildTodayMenuMock).toHaveBeenCalledTimes(1);
    expect(buildTodayMenuMock.mock.calls[0][0]).toEqual(renamed);
    expect(screen.getByTestId("today-pick-phrase-name")).toHaveTextContent("名前を変えたフレーズ");
  });
});
