import { act, render } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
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
let mockFocusEffect: (() => void | (() => void)) | null = null;
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: (effect: () => void | (() => void)) => {
    mockFocusEffect = effect;
  },
}));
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
jest.mock("@/shared/hooks/useHardwareBackWhileFocused", () => ({ useHardwareBackWhileFocused: () => {} }));
jest.mock("@/features/practice/hooks/useMetronomeSettings", () => ({
  useMetronomeSettings: () => ({ bpm: 85, enabled: false, beatsPerBar: 4 }),
}));
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => ({ useKeepAwakeWhileFocused: () => {} }));
const mockPlayer = {
  mounts: 0,
  posted: [] as Record<string, unknown>[],
  onPlayerReady: null as ((duration: number) => void) | null,
  onUnexpectedNavigation: null as (() => void) | null,
};
jest.mock("../VideoPlayerCard", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    VideoPlayerCard: React.forwardRef(function MockPlayer(
      props: { onPlayerReady: (duration: number) => void; onUnexpectedNavigation: () => void },
      ref: React.Ref<unknown>,
    ) {
      React.useImperativeHandle(ref, () => ({
        postMessage: (data: string) => mockPlayer.posted.push(JSON.parse(data)),
      }));
      React.useEffect(() => {
        mockPlayer.mounts += 1;
      }, []);
      mockPlayer.onPlayerReady = props.onPlayerReady;
      mockPlayer.onUnexpectedNavigation = props.onUnexpectedNavigation;
      return null;
    }),
  };
});
jest.mock("../PracticeControlPanel", () => ({ PracticeControlPanel: () => null }));
jest.mock("../PracticeSessionBar", () => ({ PracticeSessionBar: () => null }));
jest.mock("../PhraseResultSheet", () => ({ PhraseResultSheet: () => null }));
jest.mock("../SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));

const originalCurrentState = AppState.currentState;

/** react-native の jest モックでは currentState が関数のため、実機と同じ文字列に差し替える */
function setAppState(state: AppStateStatus): void {
  Object.defineProperty(AppState, "currentState", { value: state, configurable: true, writable: true });
}

afterEach(() => {
  Object.defineProperty(AppState, "currentState", { value: originalCurrentState, configurable: true, writable: true });
});

const initialState = usePracticeStore.getState();

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
  mockFocusEffect = null;
  mockPlayer.mounts = 0;
  mockPlayer.posted = [];
  mockPlayer.onPlayerReady = null;
  mockPlayer.onUnexpectedNavigation = null;
  setAppState("active");
  jest.spyOn(AppState, "addEventListener").mockImplementation(
    () => ({ remove: jest.fn() }) as unknown as ReturnType<typeof AppState.addEventListener>,
  );
});

afterEach(() => {
  jest.restoreAllMocks();
});

/** 動画を読み込み、練習タブにフォーカスを当てる。返り値はフォーカスを外す関数 */
function renderLoadingPlayer(): () => void {
  act(() => {
    usePracticeStore.getState().startPhrasePractice({ ...PHRASE, startSec: 12.7 }, todayGoalBpm(85));
  });
  render(<PracticeTab onOpenAddVideo={jest.fn()} />);
  let cleanup: void | (() => void) = undefined;
  act(() => {
    cleanup = mockFocusEffect?.();
  });
  return () => {
    act(() => {
      if (typeof cleanup === "function") cleanup();
    });
  };
}

function deliverReady(): void {
  act(() => {
    mockPlayer.onPlayerReady?.(200);
  });
}

describe("PracticeTab で準備完了前にプレイヤーが見えなくなったとき", () => {
  it("準備完了前にタブのフォーカスが外れたら、準備完了時に最後に送る命令は一時停止で、再生は送らない", () => {
    const blur = renderLoadingPlayer();
    blur();
    mockPlayer.posted = [];

    deliverReady();

    expect(mockPlayer.posted.at(-1)).toEqual({ action: "pause" });
    expect(mockPlayer.posted).not.toContainEqual({ action: "play" });
  });

  it("タブにフォーカスがあってもアプリが裏に回っていれば、準備完了時に最後に一時停止を送る", () => {
    renderLoadingPlayer();
    setAppState("background");

    deliverReady();

    expect(mockPlayer.posted.at(-1)).toEqual({ action: "pause" });
  });

  it("タブにフォーカスがあり前面なら、準備完了時に一時停止を送らない（開いたら再生する）", () => {
    renderLoadingPlayer();

    deliverReady();

    expect(mockPlayer.posted).toContainEqual({ action: "seek", time: 12.7 });
    expect(mockPlayer.posted).not.toContainEqual({ action: "pause" });
  });
});
