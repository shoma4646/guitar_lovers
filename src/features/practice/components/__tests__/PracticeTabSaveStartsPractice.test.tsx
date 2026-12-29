import { act, render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo, Alert, type AlertButton } from "react-native";
import type { SavePhraseRequest } from "../SavePhraseSheet";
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
const mockSavePhraseAsync = jest.fn(async (_phrase: PracticePhrase) => {});
jest.mock("@/features/practice/api/useSavePracticePhrase", () => ({
  useSavePracticePhrase: () => ({ mutateAsync: mockSavePhraseAsync }),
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
const mockPromptReminder = jest.fn(async () => {});
jest.mock("@/features/reminder/hooks/useReminderPermissionPrompt", () => ({
  useReminderPermissionPrompt: () => mockPromptReminder,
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

jest.mock("../PhraseResultSheet", () => ({ PhraseResultSheet: () => null }));
let mockOnDismissed: (() => void) | null = null;
let mockOnSave: ((input: SavePhraseRequest) => Promise<void>) | null = null;
jest.mock("../SavePhraseSheet", () => ({
  SavePhraseSheet: (props: { onSave: (input: SavePhraseRequest) => Promise<void>; onDismissed: () => void }) => {
    mockOnSave = props.onSave;
    mockOnDismissed = props.onDismissed;
    return null;
  },
}));

const initialState = usePracticeStore.getState();
const INPUT: SavePhraseRequest = { name: "サビ", currentBpm: 90, targetBpm: 130, beatsPerBar: 3 };
const SAVED_NOTICE = "保存しました。「サビ」を練習メニューに追加しました";

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
  mockSavePhraseAsync.mockClear();
  mockPromptReminder.mockClear();
  mockOnSave = null;
  jest.restoreAllMocks();
});

function prepareLoopOnLoadedVideo() {
  act(() => {
    const store = usePracticeStore.getState();
    store.loadVideo(PHRASE.videoId, PHRASE.videoTitle);
    store.markPlayerReady(120);
    store.setABLoop({ pointA: 30, pointB: 40, enabled: true });
    store.addBookmark({ id: "b1", time: 35, label: "目印", createdAt: "2026-09-01T00:00:00.000Z" });
  });
}

/** 保存し、iOSと同じく保存の後でシートが閉じ終わるまで進める */
async function save(input: SavePhraseRequest = INPUT) {
  await saveWithoutDismissing(input);
  await act(async () => mockOnDismissed?.());
}

async function saveWithoutDismissing(input: SavePhraseRequest = INPUT) {
  if (!mockOnSave) throw new Error("SavePhraseSheet が描画されていません");
  const onSave = mockOnSave;
  await act(async () => {
    await onSave(input);
  });
}

function alertButtons(title: string): AlertButton[] {
  const call = (Alert.alert as jest.Mock).mock.calls.find(([t]) => t === title);
  if (!call) throw new Error(`「${title}」のダイアログが出ていません`);
  return call[2] as AlertButton[];
}

describe("PracticeTab でフレーズとして保存するデータ", () => {
  function prepareDecimalLoop(videoTitle: string) {
    act(() => {
      const store = usePracticeStore.getState();
      store.loadVideo(PHRASE.videoId, videoTitle);
      store.markPlayerReady(120);
      store.setPlaybackRate(0.75);
      store.setABLoop({ pointA: 30.4, pointB: 41.7, enabled: true });
    });
  }

  it("小数の区間・0.75倍・保存時BPMをそのまま保存する", async () => {
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    prepareDecimalLoop(PHRASE.videoTitle);
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    await save();

    expect(mockSavePhraseAsync).toHaveBeenCalledTimes(1);
    const saved = mockSavePhraseAsync.mock.calls[0][0];
    expect(saved).toEqual({
      id: "uuid",
      beatsPerBar: 3,
      videoId: PHRASE.videoId,
      videoTitle: "テスト動画",
      name: "サビ",
      startSec: 30.4,
      endSec: 41.7,
      initialBpm: 90,
      targetBpm: 130,
      playbackRate: 0.75,
      createdAt: expect.any(String),
      updatedAt: saved.createdAt,
    });
  });

  it("動画名が取れていないときは動画IDを含む代替名で保存する", async () => {
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    prepareDecimalLoop("");
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    await save();

    expect(mockSavePhraseAsync.mock.calls[0][0].videoTitle).toBe(`YouTube動画 (${PHRASE.videoId})`);
  });
});

describe("PracticeTab で区間をフレーズとして保存した直後", () => {
  it("そのまま練習中になり、回数0・目標BPMが保存時の現在BPMの練習中バーが出る", async () => {
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    prepareLoopOnLoadedVideo();
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    expect(screen.queryByRole("button", { name: /^1回弾いた/ })).toBeNull();

    await save();

    expect(screen.getByRole("button", { name: "1回弾いた、現在0/3回" })).toBeTruthy();
    const { activePhrasePractice, metronomeBpm } = usePracticeStore.getState();
    const saved = mockSavePhraseAsync.mock.calls[0][0];
    expect(activePhrasePractice).toMatchObject({ phrase: saved, goalBpm: 90, completedReps: 0 });
    expect(metronomeBpm).toBe(90);
  });

  it("保存の前後で動画は作り直されず、ブックマークも残る", async () => {
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    prepareLoopOnLoadedVideo();
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    const before = usePracticeStore.getState();

    await save();

    const after = usePracticeStore.getState();
    expect(after.videoLoadNonce).toBe(before.videoLoadNonce);
    expect(after.bookmarks).toEqual(before.bookmarks);
    expect(after.abLoop).toEqual(before.abLoop);
  });

  it("ダイアログを挟まず、帯と読み上げで保存を知らせてリマインドの確認へ進む", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
    prepareLoopOnLoadedVideo();
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    await save();

    expect(alertSpy).not.toHaveBeenCalled();
    expect(within(screen.getByTestId("practice-notice")).getByText(SAVED_NOTICE)).toBeOnTheScreen();
    expect(announceSpy).toHaveBeenCalledWith(SAVED_NOTICE);
    expect(mockPromptReminder).toHaveBeenCalledTimes(1);
  });

  it("シートが閉じ終わるまで、リマインドの確認を出さない", async () => {
    prepareLoopOnLoadedVideo();
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    await saveWithoutDismissing();
    expect(screen.getByText(SAVED_NOTICE)).toBeOnTheScreen();
    expect(mockPromptReminder).not.toHaveBeenCalled();

    act(() => mockOnDismissed?.());
    expect(mockPromptReminder).toHaveBeenCalledTimes(1);
  });

  it("練習中のフレーズの回数が0なら、2分たっていても確認せずに切り替える", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    act(() => {
      const store = usePracticeStore.getState();
      store.startPhrasePractice(PHRASE, todayGoalBpm(85));
      const active = usePracticeStore.getState().activePhrasePractice;
      if (active) store.setActivePhrasePractice({ ...active, startedAt: Date.now() - 120_000 });
      store.setABLoop({ pointA: 30, pointB: 40, enabled: true });
    });
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    await save();

    expect(alertSpy).not.toHaveBeenCalled();
    expect(usePracticeStore.getState().activePhrasePractice?.phrase.name).toBe("サビ");
  });

  describe("別のフレーズを1回以上弾いている練習中に保存したとき", () => {
    function prepareActivePracticeWithReps() {
      act(() => {
        const store = usePracticeStore.getState();
        store.startPhrasePractice(PHRASE, todayGoalBpm(85));
        store.markPlayerReady(120);
        store.incrementCompletedReps();
        store.setABLoop({ pointA: 30, pointB: 40, enabled: true });
      });
    }

    it("切り替えの確認を出し、「切り替える」で新しいフレーズの練習中になる", async () => {
      jest.spyOn(Alert, "alert").mockImplementation(() => {});
      prepareActivePracticeWithReps();
      render(<PracticeTab onOpenAddVideo={jest.fn()} />);

      await save();

      expect(mockSavePhraseAsync).toHaveBeenCalledTimes(1);
      expect(usePracticeStore.getState().activePhrasePractice?.phrase.id).toBe(PHRASE.id);
      act(() => {
        alertButtons("練習中の記録が消えます").find((b) => b.text === "切り替える")?.onPress?.();
      });

      const { activePhrasePractice } = usePracticeStore.getState();
      expect(activePhrasePractice?.phrase.name).toBe("サビ");
      expect(activePhrasePractice?.completedReps).toBe(0);
      expect(screen.getByText(SAVED_NOTICE)).toBeOnTheScreen();
    });

    it("「キャンセル」なら前のフレーズの回数を残し、保存できたことは知らせる", async () => {
      jest.spyOn(Alert, "alert").mockImplementation(() => {});
      prepareActivePracticeWithReps();
      render(<PracticeTab onOpenAddVideo={jest.fn()} />);

      await save();
      act(() => {
        alertButtons("練習中の記録が消えます").find((b) => b.text === "キャンセル")?.onPress?.();
      });

      const { activePhrasePractice } = usePracticeStore.getState();
      expect(activePhrasePractice?.phrase.id).toBe(PHRASE.id);
      expect(activePhrasePractice?.completedReps).toBe(1);
      expect(screen.getByText(SAVED_NOTICE)).toBeOnTheScreen();
    });
  });
});
