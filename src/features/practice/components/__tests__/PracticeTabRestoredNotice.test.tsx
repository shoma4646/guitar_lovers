import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { usePracticeStore } from "@/stores/practice";
import { PRACTICE_DRAFT_VERSION, type PracticeDraft } from "@/shared/lib/schemas/practiceDraft";
import { PracticeTab } from "../PracticeTab";

const NOTICE = "前回の続きを復元しました";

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
jest.mock("@/features/practice/api/usePhraseAttempts", () => ({ usePhraseAttempts: () => ({ data: [] }) }));
jest.mock("@/features/practice/api/usePracticePhrases", () => ({ usePracticePhrases: () => ({ data: [] }) }));
jest.mock("@/features/practice/api/usePracticeSettings", () => ({
  usePracticeSettings: () => ({ settings: { loopGapSec: 0, countsLoops: true }, updateSettings: jest.fn() }),
}));
jest.mock("@/features/practice/api/useVideoPresets", () => ({ useVideoPresets: () => ({ data: [] }) }));
jest.mock("@/features/reminder/hooks/useReminderPermissionPrompt", () => ({
  useReminderPermissionPrompt: () => jest.fn(),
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
const mockPlayer = {
  posted: [] as Record<string, unknown>[],
  onPlayerReady: null as ((duration: number | null) => void) | null,
};
jest.mock("../VideoPlayerCard", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    VideoPlayerCard: React.forwardRef(function MockPlayer(
      props: { onPlayerReady: (duration: number | null) => void },
      ref: React.Ref<unknown>,
    ) {
      React.useImperativeHandle(ref, () => ({
        postMessage: (data: string) => mockPlayer.posted.push(JSON.parse(data)),
      }));
      mockPlayer.onPlayerReady = props.onPlayerReady;
      return null;
    }),
  };
});
jest.mock("../PracticeControlPanel", () => ({ PracticeControlPanel: () => null }));
jest.mock("../PracticeSessionBar", () => ({ PracticeSessionBar: () => null }));
jest.mock("../PhraseResultSheet", () => ({ PhraseResultSheet: () => null }));
jest.mock("../SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));
jest.mock("../PracticeMenuSheet", () => ({ PracticeMenuSheet: () => null }));
jest.mock("../TodayPickCard", () => ({ TodayPickCard: () => null }));
jest.mock("../TodayPhraseRows", () => ({ TodayPhraseRows: () => null }));
jest.mock("../AllPhrasesSheet", () => ({ AllPhrasesSheet: () => null }));

const VIDEO_DRAFT: PracticeDraft = {
  version: PRACTICE_DRAFT_VERSION,
  savedAt: "2026-09-20T00:00:00.000Z",
  video: {
    id: "abc123def45",
    title: "テスト動画",
    abLoop: { pointA: 10, pointB: 20, enabled: true },
    bookmarks: [],
    playbackRate: 1,
    metronomeBpm: 85, metronomeBeatsPerBar: 4,
    activePractice: null,
    pendingAttemptId: null,
  },
  timer: null,
};
const TIMER_DRAFT: PracticeDraft = { ...VIDEO_DRAFT, video: null, timer: { elapsedMs: 5000, startedAt: null } };

const initialState = usePracticeStore.getState();
let announceSpy: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers();
  usePracticeStore.setState(initialState, true);
  mockPlayer.posted = [];
  mockPlayer.onPlayerReady = null;
  announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
});

afterEach(() => {
  announceSpy.mockRestore();
  jest.useRealTimers();
});

function restore(draft: PracticeDraft) {
  act(() => usePracticeStore.getState().restorePracticeDraft(draft));
}

describe("練習の続きを戻した知らせ", () => {
  it.each([
    ["動画を戻したとき", VIDEO_DRAFT],
    ["タイマーだけを戻したとき", TIMER_DRAFT],
  ])("%s、描画済みの練習タブに表示して1回だけ読み上げ、しばらくすると消える", (_label, draft) => {
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    expect(screen.queryByText(NOTICE)).toBeNull();

    restore(draft);

    expect(screen.getByText(NOTICE)).toBeOnTheScreen();
    expect(announceSpy.mock.calls).toEqual([[NOTICE]]);

    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("練習タブを描画する前に戻っていても知らせ、描画し直しても繰り返さない", () => {
    restore(VIDEO_DRAFT);

    render(<PracticeTab onOpenAddVideo={jest.fn()} />).unmount();
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    expect(announceSpy.mock.calls).toEqual([[NOTICE]]);
  });

  it("戻していなければ何も知らせない", () => {
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    expect(announceSpy).not.toHaveBeenCalled();
  });
});

describe("戻した動画の再生", () => {
  function deliverReady() {
    mockPlayer.posted = [];
    act(() => mockPlayer.onPlayerReady?.(180));
  }

  it("起動しただけで音が出ないよう、準備完了時に最後に一時停止を送る", () => {
    restore(VIDEO_DRAFT);
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    deliverReady();

    expect(mockPlayer.posted.at(-1)).toEqual({ action: "pause" });
  });

  it("その後に自分で開いた動画は、これまでどおり再生を止めない", () => {
    restore(VIDEO_DRAFT);
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    act(() => usePracticeStore.getState().loadVideo("zyx987wvu65", "次の動画"));

    deliverReady();

    expect(mockPlayer.posted).not.toContainEqual({ action: "pause" });
  });
});
