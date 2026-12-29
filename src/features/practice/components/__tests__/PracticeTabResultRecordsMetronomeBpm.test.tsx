import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react-native";
import { createAppQueryClient } from "@/shared/lib/createAppQueryClient";
import {
  getPhraseAttempts,
  recordPhraseResult,
  savePracticePhrase,
} from "@/shared/services/storage";
import { usePracticeStore } from "@/stores/practice";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import { PracticeTab } from "../PracticeTab";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";

const GOAL_BPM = 85;
const MOCK_METRONOME_BPM = 80;

const PHRASE: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "テスト動画",
  name: "イントロ",
  startSec: 10,
  endSec: 20,
  initialBpm: 70,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: () => {} }));
let mockUuidCount = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `uuid-${++mockUuidCount}` }));
jest.mock("@/features/practice/api/useSavePracticePhrase", () => ({
  useSavePracticePhrase: () => ({ mutateAsync: jest.fn() }),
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
  useMetronomeSettings: () => ({ bpm: MOCK_METRONOME_BPM, enabled: false, beatsPerBar: 4 }),
}));
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => ({ useKeepAwakeWhileFocused: () => {} }));
jest.mock("../VideoPlayerCard", () => ({ VideoPlayerCard: () => null }));
jest.mock("../PracticeControlPanel", () => ({ PracticeControlPanel: () => null }));
type SessionBarProps = { onFinish: () => void };
const mockSessionBar: { props: SessionBarProps | null } = { props: null };
jest.mock("../PracticeSessionBar", () => ({
  PracticeSessionBar: (props: SessionBarProps) => {
    mockSessionBar.props = props;
    return null;
  },
}));
type ResultSheetProps = {
  attempts: PhraseAttempt[];
  onClose: () => void;
  onSubmit: (input: { result: "ok" | "partial" | "ng" }, action: "next" | "finish") => Promise<void>;
};
const mockResultSheet: { props: ResultSheetProps | null } = { props: null };
jest.mock("../PhraseResultSheet", () => ({
  PhraseResultSheet: (props: ResultSheetProps) => {
    mockResultSheet.props = props;
    return null;
  },
}));
jest.mock("../SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));

function sessionBar(): SessionBarProps {
  if (!mockSessionBar.props) throw new Error("練習中バーが描画されていない");
  return mockSessionBar.props;
}

function resultSheet(): ResultSheetProps {
  if (!mockResultSheet.props) throw new Error("結果シートが描画されていない");
  return mockResultSheet.props;
}

const initialState = usePracticeStore.getState();
let queryClient: QueryClient;

beforeEach(async () => {
  await AsyncStorage.clear();
  usePracticeStore.setState(initialState, true);
  mockSessionBar.props = null;
  mockResultSheet.props = null;
  mockUuidCount = 0;
  queryClient = createAppQueryClient();
  // gcタイマーが残るとjestが終了しないため止める
  const defaults = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({
    queries: { ...defaults.queries, gcTime: Infinity },
    mutations: { ...defaults.mutations, gcTime: Infinity },
  });
});

afterEach(() => {
  queryClient.clear();
  jest.restoreAllMocks();
});

describe("PracticeTab の記録するBPM", () => {
  it("目標より低いメトロノームで「弾けた」を記録すると、記録はメトロノームのBPMになる", async () => {
    await savePracticePhrase(PHRASE);

    act(() => {
      usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(GOAL_BPM));
    });
    render(
      <QueryClientProvider client={queryClient}>
        <PracticeTab onOpenAddVideo={jest.fn()} />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));

    act(() => sessionBar().onFinish());
    await act(async () => {
      await resultSheet().onSubmit({ result: "ok" }, "finish");
    });

    const attempts = await getPhraseAttempts();
    expect(attempts).toHaveLength(1);
    expect(attempts[0].bpm).toBe(MOCK_METRONOME_BPM);
  });
});

describe("PracticeTab の記録する回数", () => {
  async function recordAfterReps(reps: number) {
    await savePracticePhrase(PHRASE);
    act(() => {
      const store = usePracticeStore.getState();
      store.startPhrasePractice(PHRASE, todayGoalBpm(GOAL_BPM));
      for (let i = 0; i < reps; i++) store.incrementCompletedReps();
    });
    render(
      <QueryClientProvider client={queryClient}>
        <PracticeTab onOpenAddVideo={jest.fn()} />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));

    act(() => sessionBar().onFinish());
    await act(async () => {
      await resultSheet().onSubmit({ result: "partial" }, "finish");
    });
    return getPhraseAttempts();
  }

  it("2回弾いてから記録すると、記録に回数2が入る", async () => {
    const attempts = await recordAfterReps(2);

    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({ phraseId: PHRASE.id, result: "partial", reps: 2 });
  });

  it("1回も弾かずに記録すると、記録に回数を入れない", async () => {
    const attempts = await recordAfterReps(0);

    expect(attempts).toHaveLength(1);
    expect(attempts[0]).not.toHaveProperty("reps");
  });
});

describe("PracticeTab が結果シートへ渡す練習結果", () => {
  it("練習中のフレーズの保存済みの練習結果だけを渡す", async () => {
    await savePracticePhrase(PHRASE);
    const own: PhraseAttempt = {
      id: "own",
      phraseId: PHRASE.id,
      date: "2026-09-10T10:00:00.000Z",
      bpm: 75,
      result: "ok",
    };
    await recordPhraseResult(own);
    await savePracticePhrase({ ...PHRASE, id: "p2" });
    await recordPhraseResult({ ...own, id: "other", phraseId: "p2", bpm: 200 });

    act(() => {
      usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(GOAL_BPM));
    });
    render(
      <QueryClientProvider client={queryClient}>
        <PracticeTab onOpenAddVideo={jest.fn()} />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(queryClient.isFetching()).toBe(0));

    expect(resultSheet().attempts).toEqual([own]);
  });
});
