import { AccessibilityInfo } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { YOUTUBE_EMBED_ORIGIN } from "@/features/practice/lib/youtubeHtml";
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
jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(async () => {}),
  notificationAsync: jest.fn(async () => {}),
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
}));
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
  usePracticePhrases: () => ({ data: [] }),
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
const mockWebView: {
  props: { onMessage?: (event: { nativeEvent: { data: string; url: string } }) => void } | null;
} = { props: null };
jest.mock("react-native-webview", () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual<typeof import("react")>("react");
  return {
    __esModule: true,
    default: forwardRef(function MockWebView(props: NonNullable<typeof mockWebView.props>, ref) {
      mockWebView.props = props;
      useImperativeHandle(ref, () => ({ postMessage: () => {}, stopLoading: () => {} }));
      return null;
    }),
  };
});
// 共通モックのuseSharedValueは描画ごとに新しい値を返し、それに依存する副作用が毎回走って持ち越しの不具合を隠すため
jest.mock("react-native-reanimated", () => {
  const { View, Text, ScrollView } = jest.requireActual<typeof import("react-native")>("react-native");
  const { useRef } = jest.requireActual<typeof import("react")>("react");
  const identity = (value: unknown) => value;
  return {
    __esModule: true,
    default: { View, Text, ScrollView },
    useSharedValue: (initial: unknown) => useRef({ value: initial }).current,
    useAnimatedStyle: (factory: () => unknown) => factory(),
    useDerivedValue: (factory: () => unknown) => ({ value: factory() }),
    useReducedMotion: () => false,
    withTiming: identity,
    withSpring: identity,
    withDelay: (_delay: number, value: unknown) => value,
    withSequence: (...values: unknown[]) => values[values.length - 1],
    runOnJS: (fn: unknown) => fn,
    Easing: { bezier: () => identity, in: identity, out: identity, inOut: identity, linear: identity, cubic: identity },
    ReduceMotion: { System: "system", Always: "always", Never: "never" },
    ReducedMotionConfig: () => null,
  };
});
const mockSeekBar: { props: { duration: number; disabled?: boolean } | null } = { props: null };
jest.mock("../PracticeSeekBar", () => ({
  PracticeSeekBar: (props: { duration: number; disabled?: boolean }) => {
    mockSeekBar.props = props;
    return null;
  },
}));
jest.mock("../MetronomeControls", () => ({ MetronomeControls: () => null }));
jest.mock("../PracticeSessionBar", () => ({ PracticeSessionBar: () => null }));
jest.mock("../PhraseResultSheet", () => ({ PhraseResultSheet: () => null }));
jest.mock("../SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));

const initialState = usePracticeStore.getState();
let announceSpy: jest.SpyInstance;

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
  mockWebView.props = null;
  mockSeekBar.props = null;
  announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
});

afterEach(() => {
  announceSpy.mockRestore();
});

function playerSays(payload: object) {
  if (!mockWebView.props?.onMessage) throw new Error("WebViewにonMessageが渡されていない");
  const { onMessage } = mockWebView.props;
  act(() => onMessage({ nativeEvent: { data: JSON.stringify(payload), url: `${YOUTUBE_EMBED_ORIGIN}/` } }));
}

function pointButton(point: "A" | "B") {
  return screen.getByRole("button", { name: new RegExp(`^${point}点、`) });
}

/** 動画Aを2:30まで再生してから、別の動画Bを開く（Bのプレイヤーはまだ準備前） */
function playVideoAThenOpenVideoB(options?: { startSecondsOfB: number }) {
  act(() => usePracticeStore.getState().loadVideo("videoAAAAAA", "動画A"));
  render(<PracticeTab onOpenAddVideo={jest.fn()} />);
  playerSays({ type: "ready", duration: 300 });
  playerSays({ type: "time", currentTime: 150 });
  act(() =>
    usePracticeStore.getState().loadVideo(
      "videoBBBBBB",
      "動画B",
      options && { abLoop: { pointA: options.startSecondsOfB, pointB: null, enabled: false } },
    ),
  );
}

describe("PracticeTab の動画の読み込み中", () => {
  it("準備前の動画Bでは、A点を押しても前の動画Aの再生位置で区間を設定しない", () => {
    playVideoAThenOpenVideoB();

    fireEvent.press(pointButton("A"));

    expect(pointButton("A").props.accessibilityState).toMatchObject({ disabled: true });
    expect(usePracticeStore.getState().abLoop.pointA).toBeNull();
  });

  it("準備前はブックマークも追加できない", () => {
    playVideoAThenOpenVideoB();

    fireEvent.press(screen.getByRole("button", { name: /^ブックマークを追加/ }));

    expect(usePracticeStore.getState().bookmarks).toEqual([]);
  });

  it("準備前は「動画を読み込み中」を表示し、準備ができたら消す", () => {
    playVideoAThenOpenVideoB();

    expect(screen.getByLabelText("動画を読み込み中")).toBeTruthy();

    playerSays({ type: "ready", duration: 200 });

    expect(screen.queryByLabelText("動画を読み込み中")).toBeNull();
  });

  it("準備ができた後にA点を押すと、前の動画の位置ではなく動画Bの開始位置で設定する", () => {
    playVideoAThenOpenVideoB();
    playerSays({ type: "ready", duration: 200 });

    fireEvent.press(pointButton("A"));

    expect(usePracticeStore.getState().abLoop.pointA).toBe(0);
  });

  it("動画Bを途中の位置から開いたときは、その開始位置を基準に設定する", () => {
    playVideoAThenOpenVideoB({ startSecondsOfB: 30 });
    playerSays({ type: "ready", duration: 200 });

    fireEvent.press(screen.getByRole("button", { name: /^ブックマークを追加/ }));

    expect(usePracticeStore.getState().bookmarks.map((b) => b.time)).toEqual([30]);
  });

  it("同じ動画のまま別の区間へ移ったときも、移動前の再生位置を使わない", () => {
    act(() => usePracticeStore.getState().loadVideo("videoAAAAAA", "動画A"));
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    playerSays({ type: "ready", duration: 300 });
    playerSays({ type: "time", currentTime: 150 });
    act(() =>
      usePracticeStore.getState().loadVideo("videoAAAAAA", "動画A", {
        abLoop: { pointA: 30, pointB: null, enabled: false },
      }),
    );

    fireEvent.press(screen.getByRole("button", { name: /^ブックマークを追加/ }));

    expect(usePracticeStore.getState().bookmarks.map((b) => b.time)).toEqual([30]);
  });
});

describe("PracticeTab で長さ0の準備完了が届いたとき", () => {
  function openVideoAndBecomeReadyWithoutDuration() {
    act(() => usePracticeStore.getState().loadVideo("videoAAAAAA", "動画A"));
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    playerSays({ type: "ready", duration: 0 });
  }

  it("「動画を読み込み中」が消え、A点・B点を押して設定できる", () => {
    openVideoAndBecomeReadyWithoutDuration();
    playerSays({ type: "time", currentTime: 12.34 });

    expect(screen.queryByLabelText("動画を読み込み中")).toBeNull();
    fireEvent.press(pointButton("A"));
    playerSays({ type: "time", currentTime: 20.01 });
    fireEvent.press(pointButton("B"));

    expect(pointButton("A").props.accessibilityState).not.toMatchObject({ disabled: true });
    expect(usePracticeStore.getState().abLoop).toMatchObject({ pointA: 12.3 });
    expect(usePracticeStore.getState().abLoop.pointB).toBeCloseTo(20.1);
  });

  it("長さが分かるまではシークバーを操作できず、B点に上限をかけない", () => {
    openVideoAndBecomeReadyWithoutDuration();
    playerSays({ type: "time", currentTime: 59.97 });

    fireEvent.press(pointButton("B"));

    expect(mockSeekBar.props).toMatchObject({ disabled: true });
    expect(usePracticeStore.getState().abLoop.pointB).toBeCloseTo(60.0);
  });

  it("長さが後から届くと、シークバーとB点の上限に反映される", () => {
    openVideoAndBecomeReadyWithoutDuration();

    playerSays({ type: "duration", duration: 59.98 });
    playerSays({ type: "time", currentTime: 59.97 });
    fireEvent.press(pointButton("B"));

    expect(mockSeekBar.props).toMatchObject({ duration: 59.98, disabled: false });
    expect(usePracticeStore.getState().abLoop.pointB).toBe(59.98);
  });
});
