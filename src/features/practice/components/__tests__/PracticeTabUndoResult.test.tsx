import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AccessibilityInfo, Alert } from "react-native";
import { createAppQueryClient } from "@/shared/lib/createAppQueryClient";
import {
  getPhraseAttempts,
  getPracticePhrases,
  recordPhraseResult,
  savePracticePhrase,
} from "@/shared/services/storage";
import { usePracticeStore } from "@/stores/practice";
import type { PracticePhrase } from "@/shared/types/models";
import { resolveCurrentBpm } from "@/features/practice/lib/progression";
import { PracticeTab } from "../PracticeTab";
import type { Graduation } from "../GraduationNotice";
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
const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }), useFocusEffect: () => {} }));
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
  useMetronomeSettings: () => ({ bpm: 125, enabled: false, beatsPerBar: 4 }),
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
  graduation: Graduation | null;
  onClose: () => void;
  onSubmit: (input: { result: "ok" | "partial" | "ng"; rebased: boolean }, action: "next" | "finish") => Promise<void>;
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

const SECOND: PracticePhrase = { ...PHRASE, id: "p2", name: "Aメロ", initialBpm: 80 };
const EARLIER_OK = {
  id: "earlier",
  phraseId: "p1",
  date: "2026-09-02T00:00:00.000Z",
  bpm: 100,
  result: "ok" as const,
};

async function openWithPhrase(onOpenAddVideo = jest.fn()) {
  await savePracticePhrase(SECOND);
  await savePracticePhrase({ ...PHRASE, initialBpm: 80 });
  await recordPhraseResult(EARLIER_OK);
  const phrase = (await getPracticePhrases()).find((p) => p.id === "p1")!;
  act(() => {
    usePracticeStore.getState().startPhrasePractice(phrase, todayGoalBpm(105));
  });
  render(
    <QueryClientProvider client={queryClient}>
      <PracticeTab onOpenAddVideo={onOpenAddVideo} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
}

async function submitResult(action: "next" | "finish", rebased = false) {
  act(() => sessionBar().onFinish());
  await act(async () => {
    await resultSheet().onSubmit({ result: "ok", rebased }, action);
  });
}

/** 卒業の知らせを閉じる操作と、閉じ終わった通知を行う */
function leaveGraduation(press: (graduation: Graduation) => void) {
  const { graduation } = resultSheet();
  if (!graduation) throw new Error("卒業の知らせが出ていない");
  act(() => press(graduation));
  act(() => graduation.onDismissed());
}

async function record(action: "next" | "finish", rebased = false) {
  await submitResult(action, rebased);
  if (resultSheet().graduation) leaveGraduation((graduation) => graduation.onClose());
}

const reachedBpm = async (id: string) => {
  const phrase = (await getPracticePhrases()).find((p) => p.id === id)!;
  return resolveCurrentBpm(phrase, (await getPhraseAttempts()).filter((a) => a.phraseId === id));
};
const attemptIds = async () => (await getPhraseAttempts()).map((a) => a.id);

describe("PracticeTab の記録直後の取り消し", () => {
  it.each(["next", "finish"] as const)(
    "%s で記録した誤りの卒業を取り消すと、その記録だけが消えて到達BPMが戻る",
    async (action) => {
      await openWithPhrase();
      await record(action);
      expect(await reachedBpm("p1")).toBe(125);
      expect(await attemptIds()).toEqual(["uuid-1", "earlier"]);

      fireEvent.press(screen.getByRole("button", { name: "元に戻す" }));

      await screen.findByText("「イントロ」の記録を取り消しました");
      expect(screen.queryByRole("button", { name: "元に戻す" })).toBeNull();
      expect(await attemptIds()).toEqual(["earlier"]);
      expect(await reachedBpm("p1")).toBe(100);
    },
  );

  it("次のフレーズの練習中に取り消しても、次のフレーズの練習は続く", async () => {
    await openWithPhrase();
    await record("next");

    fireEvent.press(screen.getByRole("button", { name: "元に戻す" }));
    await screen.findByText("「イントロ」の記録を取り消しました");

    expect(usePracticeStore.getState().activePhrasePractice?.phrase.id).toBe("p2");
  });

  it("続けて記録したときに取り消せるのは、最後の1件だけ", async () => {
    await openWithPhrase();
    await record("next");
    await record("finish");

    fireEvent.press(screen.getByRole("button", { name: "元に戻す" }));
    await screen.findByText("「Aメロ」の記録を取り消しました");

    expect(await attemptIds()).toEqual(["uuid-1", "earlier"]);
  });

  it("別の練習を始めたり動画を閉じたりしたら、取り消しの受け付けを終える", async () => {
    await openWithPhrase();
    await record("next");
    act(() => usePracticeStore.getState().clearVideo());
    expect(screen.queryByRole("button", { name: "元に戻す" })).toBeNull();

    act(() => usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(105)));
    await record("finish");
    expect(screen.getByRole("button", { name: "元に戻す" })).toBeTruthy();
    act(() => usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(105)));
    expect(screen.queryByRole("button", { name: "元に戻す" })).toBeNull();
    expect(await attemptIds()).toHaveLength(3);
  });

  it("練習を始めて画面が切り替わっても、前の記録の知らせを読み直さない", async () => {
    await openWithPhrase();
    await record("finish");
    const announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
    announceSpy.mockClear();

    act(() => usePracticeStore.getState().startPhrasePractice(SECOND, todayGoalBpm(105)));

    expect(announceSpy).not.toHaveBeenCalled();
  });

  it("動画画面では、知らせをスクロールする範囲の外に出す", async () => {
    await openWithPhrase();
    await record("next");

    expect(within(screen.getByTestId("practice-overflow-scroll")).queryByTestId("undo-toast")).toBeNull();
    expect(screen.getByTestId("undo-toast")).toBeTruthy();
    expect(screen.getByTestId("practice-overflow-scroll").props.scrollEnabled).toBe(true);
  });

  it("取り消しの保存に失敗したら記録を残し、もう一度押せる", async () => {
    await openWithPhrase();
    await record("finish");
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
    // この月の記録は1件だけなので、取り消すと月の枠ごと消す
    (AsyncStorage.removeItem as jest.Mock).mockImplementationOnce(() => Promise.reject(new Error("disk full")));

    fireEvent.press(screen.getByRole("button", { name: "元に戻す" }));
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith("保存に失敗しました", expect.any(String)));
    expect(await attemptIds()).toEqual(["uuid-1", "earlier"]);

    fireEvent.press(screen.getByRole("button", { name: "元に戻す" }));
    await screen.findByText("「イントロ」の記録を取り消しました");
    expect(await attemptIds()).toEqual(["earlier"]);
  });
});

describe("PracticeTab が保存する練習結果", () => {
  it("その日の目標BPMを残す", async () => {
    await openWithPhrase();
    await record("finish");

    const [saved] = await getPhraseAttempts();
    expect(saved).toMatchObject({ id: "uuid-1", goalBpm: 105 });
    expect(saved).not.toHaveProperty("rebased");
  });

  it("基準を置き直すと、その印を残し、置き直す前の目標は残さない", async () => {
    await openWithPhrase();
    await record("finish", true);

    const [saved] = await getPhraseAttempts();
    expect(saved).toMatchObject({ id: "uuid-1", rebased: true });
    expect(saved).not.toHaveProperty("goalBpm");
  });
});

describe("ストア評価のお願いの準備", () => {
  const isReady = () => usePracticeStore.getState().pendingReviewGraduation !== null;

  it("卒業を記録したら準備し、その記録を取り消したらやめる", async () => {
    await openWithPhrase();
    expect(isReady()).toBe(false);
    await record("finish");
    expect(isReady()).toBe(true);

    fireEvent.press(screen.getByRole("button", { name: "元に戻す" }));
    await screen.findByText("「イントロ」の記録を取り消しました");
    expect(isReady()).toBe(false);
  });

  it("卒業の後に続けた別の記録を取り消しても、準備は残す", async () => {
    await openWithPhrase();
    await record("next");
    act(() => sessionBar().onFinish());
    await act(async () => {
      await resultSheet().onSubmit({ result: "ng", rebased: false }, "finish");
    });
    fireEvent.press(screen.getByRole("button", { name: "元に戻す" }));
    await screen.findByText("「Aメロ」の記録を取り消しました");
    expect(isReady()).toBe(true);
  });

  it("卒業にならない記録では準備しない", async () => {
    await openWithPhrase();
    await record("finish");
    act(() => usePracticeStore.setState({ pendingReviewGraduation: null }));
    act(() => usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(125)));
    await record("finish");
    expect(isReady()).toBe(false);
  });
});

describe("PracticeTab の卒業の知らせ", () => {
  beforeEach(() => mockPush.mockClear());

  it("卒業になる記録を保存すると、BPMの伸びと練習した日数を伝え、閉じるまで次の1本を始めない", async () => {
    await openWithPhrase();
    await submitResult("next");

    expect(resultSheet().graduation).toMatchObject({
      visible: true,
      phraseName: "イントロ",
      startBpm: 80,
      reachedBpm: 125,
      practicedDays: 2,
      continuation: "nextPhrase",
    });
    expect(usePracticeStore.getState().activePhrasePractice).toBeNull();

    leaveGraduation((graduation) => graduation.onClose());
    expect(resultSheet().graduation).toBeNull();
    expect(usePracticeStore.getState().activePhrasePractice?.phrase.id).toBe("p2");
  });

  it("卒業済みのフレーズをもう一度記録しても出さない", async () => {
    await openWithPhrase();
    await record("finish");
    act(() => usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(125)));
    await submitResult("finish");
    expect(mockResultSheet.props?.graduation ?? null).toBeNull();
    expect(await attemptIds()).toHaveLength(3);
  });

  it("「卒業一覧を見る」は次の1本を始めずに、進捗タブの卒業一覧を開く", async () => {
    await openWithPhrase();
    await submitResult("next");
    leaveGraduation((graduation) => graduation.onOpenGraduatedList());

    expect(mockPush).toHaveBeenCalledWith("/(tabs)/progress");
    const state = usePracticeStore.getState();
    expect(state.graduatedListRequested).toBe(true);
    expect(state.activePhrasePractice).toBeNull();
    expect(state.loadedVideoId).toBeNull();
  });

  it("「次のフレーズを探す」は、知らせを閉じ終わってから動画の追加を開く", async () => {
    const onOpenAddVideo = jest.fn();
    await openWithPhrase(onOpenAddVideo);
    await submitResult("finish");
    const { graduation } = resultSheet();
    expect(graduation?.continuation).toBe("finish");
    act(() => graduation?.onFindNextPhrase());
    expect(onOpenAddVideo).not.toHaveBeenCalled();
    expect(resultSheet().graduation?.visible).toBe(false);

    act(() => graduation?.onDismissed());
    expect(onOpenAddVideo).toHaveBeenCalledTimes(1);
  });

  it("今日は終わると記録したら、知らせを閉じる前に動画を片付ける（アプリを終了しても前の動画が戻らない）", async () => {
    await openWithPhrase();
    await submitResult("finish");
    expect(resultSheet().graduation?.visible).toBe(true);
    expect(usePracticeStore.getState().loadedVideoId).toBeNull();
  });

  it.each(["next", "finish"] as const)(
    "%s で記録した知らせの表示中に別の練習が始まったら、閉じてもその練習を続ける",
    async (action) => {
      await openWithPhrase();
      await submitResult(action);
      const other: PracticePhrase = { ...PHRASE, id: "p3", name: "ソロ" };
      act(() => usePracticeStore.getState().startPhrasePractice(other, todayGoalBpm(90)));
      leaveGraduation((graduation) => graduation.onClose());

      const state = usePracticeStore.getState();
      expect(state.activePhrasePractice?.phrase.id).toBe("p3");
      expect(state.loadedVideoId).not.toBeNull();
      expect(screen.getByRole("button", { name: "元に戻す" })).toBeTruthy();
    },
  );

  it("動画の追加シートが重なっている間は「元に戻す」を出さず、閉じてから出す", async () => {
    await openWithPhrase(jest.fn(() => usePracticeStore.getState().setAddVideoSheetOpen(true)));
    await submitResult("finish");
    leaveGraduation((graduation) => graduation.onFindNextPhrase());
    expect(screen.queryByRole("button", { name: "元に戻す" })).toBeNull();

    act(() => usePracticeStore.getState().setAddVideoSheetOpen(false));
    expect(screen.getByRole("button", { name: "元に戻す" })).toBeTruthy();
  });

  it("操作の予約が無いまま閉じ終わっても、次の1本へ進む", async () => {
    await openWithPhrase();
    await submitResult("next");
    act(() => resultSheet().graduation?.onDismissed());
    expect(usePracticeStore.getState().activePhrasePractice?.phrase.id).toBe("p2");
  });
});
