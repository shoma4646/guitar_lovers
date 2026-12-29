import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { createAppQueryClient } from "@/shared/lib/createAppQueryClient";
import {
  STORAGE_KEYS,
  getPhraseAttempts,
  savePracticePhrase,
} from "@/shared/services/storage";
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
  useMetronomeSettings: () => ({ bpm: 85, enabled: false, beatsPerBar: 4 }),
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

// モック版AsyncStorageのsetItemは既にjest.fnのため、spyOnでなく実装を差し替えて戻す
const setItemMock = AsyncStorage.setItem as jest.MockedFunction<typeof AsyncStorage.setItem>;
const originalSetItemImpl = setItemMock.getMockImplementation()!;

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
  setItemMock.mockImplementation(originalSetItemImpl);
  jest.restoreAllMocks();
});

describe("PracticeTab の記録の再送", () => {
  it("保存に失敗した後に閉じて「終了」から記録し直しても、練習記録は1件のまま", async () => {
    await savePracticePhrase(PHRASE);
    let failWrite = true;
    setItemMock.mockImplementation((key, value) => {
      if (failWrite && key.startsWith(STORAGE_KEYS.PHRASE_ATTEMPTS)) {
        return Promise.reject(new Error("disk full"));
      }
      return originalSetItemImpl(key, value);
    });
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});

    act(() => {
      usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(85));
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

    expect(alertSpy).toHaveBeenCalledWith("保存に失敗しました", expect.any(String));
    expect(await getPhraseAttempts()).toHaveLength(0);
    expect(usePracticeStore.getState().activePhrasePractice?.phrase.id).toBe("p1");

    failWrite = false;
    act(() => resultSheet().onClose());
    act(() => sessionBar().onFinish());
    await act(async () => {
      await resultSheet().onSubmit({ result: "ok" }, "finish");
    });

    const attempts = await getPhraseAttempts();
    expect(attempts.map((a) => a.id)).toEqual(["uuid-1"]);
    expect(usePracticeStore.getState().activePhrasePractice).toBeNull();
  });
});
