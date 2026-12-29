import { AccessibilityInfo } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { PLAYER_LOAD_TIMEOUT_MS } from "@/features/practice/hooks/usePlayerLoadTimeout";
import { YOUTUBE_EMBED_ORIGIN } from "@/features/practice/lib/youtubeHtml";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";
import { PRACTICE_DRAFT_VERSION, type PracticeDraft } from "@/shared/lib/schemas/practiceDraft";
import type { PracticePhrase } from "@/shared/types/models";
import { usePracticeStore } from "@/stores/practice";
import { PracticeTab } from "../PracticeTab";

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

type WebViewProps = {
  source: { html: string };
  onMessage: (event: { nativeEvent: { data: string; url: string } }) => void;
  onContentProcessDidTerminate?: () => void;
  onRenderProcessGone?: () => void;
};
const mockWebView: { mounts: number; posted: Record<string, unknown>[]; props: WebViewProps | null } = {
  mounts: 0,
  posted: [],
  props: null,
};
jest.mock("react-native-webview", () => {
  const { forwardRef, useEffect, useImperativeHandle } = jest.requireActual<typeof import("react")>("react");
  return {
    __esModule: true,
    default: forwardRef(function MockWebView(props: WebViewProps, ref) {
      mockWebView.props = props;
      useEffect(() => {
        mockWebView.mounts += 1;
      }, []);
      useImperativeHandle(ref, () => ({
        postMessage: (data: string) => mockWebView.posted.push(JSON.parse(data)),
        stopLoading: () => {},
      }));
      return null;
    }),
  };
});
jest.mock("../PracticeControlPanel", () => ({ PracticeControlPanel: () => null }));
jest.mock("../PracticeSessionBar", () => ({ PracticeSessionBar: () => null }));
jest.mock("../PhraseResultSheet", () => ({ PhraseResultSheet: () => null }));
jest.mock("../SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));
jest.mock("../PracticeMenuSheet", () => ({ PracticeMenuSheet: () => null }));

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
const LOOP = { pointA: 10, pointB: 20, enabled: true };
const PROCESS_GONE_EVENTS = ["onContentProcessDidTerminate", "onRenderProcessGone"] as const;

const initialState = usePracticeStore.getState();
let announceSpy: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers();
  usePracticeStore.setState(initialState, true);
  mockWebView.mounts = 0;
  mockWebView.posted = [];
  mockWebView.props = null;
  announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
});

afterEach(() => {
  announceSpy.mockRestore();
  jest.useRealTimers();
});

function currentWebView(): WebViewProps {
  if (!mockWebView.props) throw new Error("WebViewが描画されていない");
  return mockWebView.props;
}

function playerSays(payload: object) {
  const { onMessage } = currentWebView();
  act(() => onMessage({ nativeEvent: { data: JSON.stringify(payload), url: `${YOUTUBE_EMBED_ORIGIN}/` } }));
}

function loseProcess(eventName: (typeof PROCESS_GONE_EVENTS)[number]) {
  const handler = currentWebView()[eventName];
  if (!handler) throw new Error(`WebViewに${eventName}が渡されていない`);
  act(() => handler());
}

function wait(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

/** フレーズ練習を始めて2回弾いたところ（プレイヤーはまだ準備前） */
function startPracticeWithTwoReps() {
  act(() => {
    const store = usePracticeStore.getState();
    store.startPhrasePractice(PHRASE, todayGoalBpm(85));
    store.incrementCompletedReps();
    store.incrementCompletedReps();
  });
  render(<PracticeTab onOpenAddVideo={jest.fn()} />);
}

function expectPracticeKept() {
  const state = usePracticeStore.getState();
  expect(state.abLoop).toEqual(LOOP);
  expect(state.activePhrasePractice).toMatchObject({ phrase: { id: "p1" }, completedReps: 2 });
}

describe("PracticeTab の読み込みの時間切れ", () => {
  it("準備完了が届かないまま時間切れになると、エラーカードに切り替えて読み上げ、区間と回数は保つ", () => {
    startPracticeWithTwoReps();

    wait(PLAYER_LOAD_TIMEOUT_MS);

    expect(screen.getByRole("button", { name: "もう一度読み込む" })).toBeOnTheScreen();
    expect(announceSpy).toHaveBeenCalledWith(expect.stringContaining("動画を読み込めませんでした"));
    expectPracticeKept();
  });

  it("「もう一度読み込む」で読み込み直し、また届かなければもう一度エラーカードを出す", () => {
    startPracticeWithTwoReps();
    wait(PLAYER_LOAD_TIMEOUT_MS);

    fireEvent.press(screen.getByRole("button", { name: "もう一度読み込む" }));

    expect(screen.getByLabelText("動画を読み込み中")).toBeOnTheScreen();
    expect(mockWebView.mounts).toBe(2);
    expectPracticeKept();

    wait(PLAYER_LOAD_TIMEOUT_MS);
    expect(screen.getByRole("button", { name: "もう一度読み込む" })).toBeOnTheScreen();
  });

  it("時間切れの直前に準備ができたら、その後どれだけ経ってもエラーにしない", () => {
    startPracticeWithTwoReps();
    wait(PLAYER_LOAD_TIMEOUT_MS - 1);
    playerSays({ type: "ready", duration: 200 });

    wait(PLAYER_LOAD_TIMEOUT_MS * 2);

    expect(screen.queryByRole("button", { name: "もう一度読み込む" })).toBeNull();
    expect(usePracticeStore.getState().playerError).toBeNull();
  });
});

describe.each(PROCESS_GONE_EVENTS)("PracticeTab で動画の表示が落ちたとき（%s）", (eventName) => {
  it("プレイヤーを作り直し、区間・回数・再生速度を保って、落ちる直前の再生位置へ合わせる", () => {
    startPracticeWithTwoReps();
    playerSays({ type: "ready", duration: 200 });
    act(() => usePracticeStore.getState().setPlaybackRate(0.75));
    playerSays({ type: "time", currentTime: 14.6 });
    const nonce = usePracticeStore.getState().videoLoadNonce;

    loseProcess(eventName);

    expect(usePracticeStore.getState().videoLoadNonce).toBe(nonce + 1);
    expect(mockWebView.mounts).toBe(2);
    expect(screen.getByLabelText("動画を読み込み中")).toBeOnTheScreen();
    expect(currentWebView().source.html).toContain("start: 14");
    expect(currentWebView().source.html).toContain("var desiredRate = 0.75");
    expectPracticeKept();

    mockWebView.posted = [];
    playerSays({ type: "ready", duration: 200 });

    expect(mockWebView.posted).toContainEqual({ action: "setLoop", ...LOOP, gapSec: 0 });
    expect(mockWebView.posted).toContainEqual({ action: "seek", time: 14.6 });
  });

  it("作り直しただけで音が出ないよう、再生を始めずに止めておく", () => {
    startPracticeWithTwoReps();
    playerSays({ type: "ready", duration: 200 });

    loseProcess(eventName);
    expect(currentWebView().source.html).toContain("var wantPlaying = false");

    mockWebView.posted = [];
    playerSays({ type: "ready", duration: 200 });
    expect(mockWebView.posted.at(-1)).toEqual({ action: "pause" });
    expect(mockWebView.posted).not.toContainEqual({ action: "play" });
  });

  it("作り直したプレイヤーも準備前に落ちたら、繰り返さずエラーカードを出す", () => {
    startPracticeWithTwoReps();
    loseProcess(eventName);

    loseProcess(eventName);

    expect(mockWebView.mounts).toBe(2);
    expect(screen.getByRole("button", { name: "もう一度読み込む" })).toBeOnTheScreen();
    expectPracticeKept();
  });

  it("作り直したプレイヤーの準備ができた後なら、次に落ちたときも作り直す", () => {
    startPracticeWithTwoReps();
    loseProcess(eventName);
    playerSays({ type: "ready", duration: 200 });

    loseProcess(eventName);

    expect(mockWebView.mounts).toBe(3);
    expect(usePracticeStore.getState().playerError).toBeNull();
  });
});

describe("前回の続きを戻した動画", () => {
  const DRAFT: PracticeDraft = {
    version: PRACTICE_DRAFT_VERSION,
    savedAt: "2026-09-20T00:00:00.000Z",
    video: {
      id: "abc123def45",
      title: "テスト動画",
      abLoop: LOOP,
      bookmarks: [],
      playbackRate: 1,
      metronomeBpm: 85, metronomeBeatsPerBar: 4,
      activePractice: null,
      pendingAttemptId: null,
    },
    timer: null,
  };

  it("準備完了のときにも再生を始めず、読み込み中に落ちて作り直しても止めたままにする", () => {
    act(() => usePracticeStore.getState().restorePracticeDraft(DRAFT));
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    expect(currentWebView().source.html).toContain("var wantPlaying = false");

    loseProcess("onRenderProcessGone");

    expect(currentWebView().source.html).toContain("var wantPlaying = false");
    expect(currentWebView().source.html).toContain("start: 10");
    expect(usePracticeStore.getState().abLoop).toEqual(LOOP);
  });
});
