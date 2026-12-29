import { act, render } from "@testing-library/react-native";
import { usePracticeStore, type ActivePhrasePractice } from "@/stores/practice";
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
  useSavePracticePhrase: () => ({ mutateAsync: mockSavePhrase }),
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
  usePracticeSettings: () => ({ settings: mockSettings, updateSettings: jest.fn() }),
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

type PanelProps = {
  onScrubStart: () => void;
  onScrubEnd: (time: number) => void;
  onScrubCancel: () => void;
  onTapPoint: (point: "A" | "B") => void;
  onPlayFromA: () => void;
  onTogglePlaying: () => void;
  onOpenSavePhrase: () => void;
  isPlaying: boolean;
};
type SaveProps = {
  range: { pointA: number; pointB: number } | null;
  canNudge: (point: "A" | "B", delta: number) => boolean;
  onSave: (input: { name: string; currentBpm: number; targetBpm: number }) => Promise<void>;
  onNudge: (point: "A" | "B", delta: number) => void;
};
type MenuProps = { onSeekBookmark: (time: number) => void };

const mockSavePhrase = jest.fn(async (_phrase: unknown) => {});
const mockSettings = { loopGapSec: 0, countsLoops: true };
const mockPlayer = {
  posted: [] as Record<string, unknown>[],
  onPlayerReady: null as ((duration: number) => void) | null,
  onPlayingChange: null as ((playing: boolean) => void) | null,
  onLoopCompleted: null as (() => void) | null,
};
const mockChildren = { panel: null as PanelProps | null, menu: null as MenuProps | null, save: null as SaveProps | null };

jest.mock("../VideoPlayerCard", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    VideoPlayerCard: React.forwardRef(function MockPlayer(
      props: {
        onPlayerReady: (duration: number) => void;
        onPlayingChange: (playing: boolean) => void;
        onLoopCompleted: () => void;
      },
      ref: React.Ref<unknown>,
    ) {
      React.useImperativeHandle(ref, () => ({
        postMessage: (data: string) => mockPlayer.posted.push(JSON.parse(data)),
      }));
      mockPlayer.onPlayerReady = props.onPlayerReady;
      mockPlayer.onPlayingChange = props.onPlayingChange;
      mockPlayer.onLoopCompleted = props.onLoopCompleted;
      return null;
    }),
  };
});
jest.mock("../PracticeControlPanel", () => ({
  PracticeControlPanel: (props: PanelProps) => {
    mockChildren.panel = props;
    return null;
  },
}));
jest.mock("../PracticeMenuSheet", () => ({
  PracticeMenuSheet: (props: MenuProps) => {
    mockChildren.menu = props;
    return null;
  },
}));
jest.mock("../PracticeSessionBar", () => ({ PracticeSessionBar: () => null }));
jest.mock("../PhraseResultSheet", () => ({ PhraseResultSheet: () => null }));
jest.mock("../SavePhraseSheet", () => ({
  SavePhraseSheet: (props: SaveProps) => {
    mockChildren.save = props;
    return null;
  },
}));

const initialState = usePracticeStore.getState();

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
  mockPlayer.posted = [];
  mockPlayer.onPlayerReady = null;
  mockChildren.panel = null;
  mockChildren.menu = null;
  mockChildren.save = null;
  mockSettings.countsLoops = true;
});

/** 動画を読み込んで準備完了まで進め、それまでに送った命令は捨てる */
function renderReadyVideo(abLoop: { pointA: number | null; pointB: number | null }) {
  act(() => {
    usePracticeStore.getState().loadVideo("abc123def45", "テスト動画");
    usePracticeStore.getState().setABLoop({ enabled: false, ...abLoop });
  });
  render(<PracticeTab onOpenAddVideo={jest.fn()} />);
  act(() => {
    mockPlayer.onPlayerReady?.(200);
  });
  mockPlayer.posted = [];
  const panel = mockChildren.panel;
  const menu = mockChildren.menu;
  if (!panel || !menu) throw new Error("コントロールパネルとメニューが描画されていない");
  return { panel, menu };
}

describe("PracticeTab のシークバー操作で送る命令", () => {
  it("ドラッグ開始で一時停止だけを送る", () => {
    const { panel } = renderReadyVideo({ pointA: null, pointB: null });

    act(() => panel.onScrubStart());

    expect(mockPlayer.posted).toEqual([{ action: "pause" }]);
  });

  it("再生中にドラッグして離したら、その位置へシークしてから再生する", () => {
    const { panel } = renderReadyVideo({ pointA: null, pointB: null });
    act(() => mockPlayer.onPlayingChange?.(true));

    act(() => panel.onScrubStart());
    act(() => mockPlayer.onPlayingChange?.(false));
    act(() => panel.onScrubEnd(30));

    expect(mockPlayer.posted).toEqual([{ action: "pause" }, { action: "seek", time: 30 }, { action: "play" }]);
  });

  it("自動で始まる再生の読み込み待ちの間にドラッグしても、再生に戻る", () => {
    const { panel } = renderReadyVideo({ pointA: null, pointB: null });

    act(() => panel.onScrubStart());
    act(() => panel.onScrubEnd(30));

    expect(mockPlayer.posted.at(-1)).toEqual({ action: "play" });
  });

  it("YouTube側で止めた後にドラッグして離しても再生しない", () => {
    const { panel } = renderReadyVideo({ pointA: null, pointB: null });
    act(() => mockPlayer.onPlayingChange?.(true));
    act(() => mockPlayer.onPlayingChange?.(false));

    act(() => panel.onScrubStart());
    act(() => panel.onScrubEnd(30));

    expect(mockPlayer.posted).toEqual([{ action: "pause" }, { action: "seek", time: 30 }]);
  });

  it("再生に戻った知らせが届く前に続けてドラッグしても、再生に戻る", () => {
    const { panel } = renderReadyVideo({ pointA: null, pointB: null });
    act(() => mockPlayer.onPlayingChange?.(true));
    act(() => panel.onScrubStart());
    act(() => panel.onScrubEnd(30));
    // 1回目のドラッグで止めたときの知らせが、再生の命令より後に届く
    act(() => mockPlayer.onPlayingChange?.(false));
    act(() => panel.onScrubStart());
    act(() => panel.onScrubEnd(40));

    expect(mockPlayer.posted.at(-1)).toEqual({ action: "play" });
  });

  it("ドラッグが中断されたらシークせず、再生中だったときだけ再生に戻す", () => {
    const { panel } = renderReadyVideo({ pointA: null, pointB: null });
    act(() => mockPlayer.onPlayingChange?.(false));
    act(() => panel.onScrubStart());
    act(() => panel.onScrubCancel());
    expect(mockPlayer.posted).toEqual([{ action: "pause" }]);

    act(() => mockPlayer.onPlayingChange?.(true));
    act(() => panel.onScrubStart());
    act(() => panel.onScrubCancel());
    expect(mockPlayer.posted.at(-1)).toEqual({ action: "play" });
  });
});

describe("PracticeTab のA点・B点タップとブックマークで送る命令", () => {
  it.each([
    ["A", 10.3],
    ["B", 42.6],
  ] as const)("%s点をタップすると、その点の位置（%s秒）へシークする", (point, time) => {
    const { panel } = renderReadyVideo({ pointA: 10.3, pointB: 42.6 });

    act(() => panel.onTapPoint(point));

    expect(mockPlayer.posted).toEqual([{ action: "seek", time }]);
  });

  it("未設定の点をタップしても何も送らない", () => {
    const { panel } = renderReadyVideo({ pointA: null, pointB: null });

    act(() => panel.onTapPoint("A"));
    act(() => panel.onTapPoint("B"));

    expect(mockPlayer.posted).toEqual([]);
  });

  it("ブックマークを選ぶとその位置へシークする", () => {
    const { menu } = renderReadyVideo({ pointA: null, pointB: null });

    act(() => menu.onSeekBookmark(83));

    expect(mockPlayer.posted).toEqual([{ action: "seek", time: 83 }]);
  });
});

describe("PracticeTab の再生ボタン", () => {
  it("動画の状態に合わせて表示を変え、押すと反対の命令を送る", () => {
    renderReadyVideo({ pointA: null, pointB: null });
    expect(mockChildren.panel?.isPlaying).toBe(false);
    act(() => mockChildren.panel?.onTogglePlaying());

    act(() => mockPlayer.onPlayingChange?.(true));
    expect(mockChildren.panel?.isPlaying).toBe(true);
    act(() => mockChildren.panel?.onTogglePlaying());

    expect(mockPlayer.posted).toEqual([{ action: "play" }, { action: "pause" }]);
  });

  it("「A点から再生」はA点へ移して再生する", () => {
    const { panel } = renderReadyVideo({ pointA: 10.3, pointB: 42.6 });
    act(() => panel.onPlayFromA());
    expect(mockPlayer.posted).toEqual([{ action: "seek", time: 10.3 }, { action: "play" }]);
  });
});

describe("PracticeTab の区間の微調整", () => {
  it("A点を動かすと区間が変わり、動かしたA点から再生する", () => {
    renderReadyVideo({ pointA: 12.3, pointB: 42.6 });
    act(() => mockChildren.save?.onNudge("A", 0.1));

    expect(usePracticeStore.getState().abLoop).toMatchObject({ pointA: 12.4, pointB: 42.6 });
    expect(mockChildren.save?.range).toEqual({ pointA: 12.4, pointB: 42.6 });
    expect(mockPlayer.posted).toEqual(
      expect.arrayContaining([{ action: "seek", time: 12.4 }, { action: "play" }]),
    );
  });

  it("B点を動かすと、B点の1秒前（区間が1秒より短ければA点）から再生する", () => {
    renderReadyVideo({ pointA: 12, pointB: 42 });
    act(() => mockChildren.save?.onNudge("B", -0.1));
    expect(mockPlayer.posted).toContainEqual({ action: "seek", time: 41.9 - 1 });

    act(() => usePracticeStore.getState().setABLoop({ pointA: 41.5 }));
    act(() => mockChildren.save?.onNudge("B", -0.1));
    expect(mockPlayer.posted).toContainEqual({ action: "seek", time: 41.5 });
  });

  it("動かした後に保存したフレーズの区間は、動かした後の値になる", async () => {
    renderReadyVideo({ pointA: 12.3, pointB: 42.6 });
    act(() => mockChildren.save?.onNudge("A", 0.1));
    await act(async () => mockChildren.save?.onSave({ name: "リフ", currentBpm: 80, targetBpm: 120 }));
    expect(mockSavePhrase).toHaveBeenCalledWith(expect.objectContaining({ startSec: 12.4, endSec: 42.6 }));
  });

  it("動画の長さを超える向きには動かせない", () => {
    renderReadyVideo({ pointA: 12, pointB: 200 });
    expect(mockChildren.save?.canNudge("B", 0.1)).toBe(false);
    act(() => mockChildren.save?.onNudge("B", 0.1));
    expect(usePracticeStore.getState().abLoop.pointB).toBe(200);
    expect(mockPlayer.posted).toEqual([]);
  });
});

describe("ABループを1周弾き終えたとき", () => {
  const startPractice = () =>
    act(() =>
      usePracticeStore.setState({
        activePhrasePractice: {
          phrase: {
            id: "p1",
            videoId: "abc123def45",
            videoTitle: "動画",
            name: "リフ",
            startSec: 10,
            endSec: 20,
            initialBpm: 80,
            targetBpm: 120,
            playbackRate: 1,
            createdAt: "2026-09-01T00:00:00.000Z",
            updatedAt: "2026-09-01T00:00:00.000Z",
          },
          goalBpm: 85,
          targetReps: 3,
          completedReps: 0,
          startedAt: 1,
        } as ActivePhrasePractice,
      }),
    );
  const reps = () => usePracticeStore.getState().activePhrasePractice?.completedReps;

  it("練習中フレーズの回数を1増やす", () => {
    renderReadyVideo({ pointA: 10, pointB: 20 });
    startPractice();
    act(() => mockPlayer.onLoopCompleted?.());
    expect(reps()).toBe(1);
  });

  it("保存シートを開いている間は数えない", () => {
    renderReadyVideo({ pointA: 10, pointB: 20 });
    startPractice();
    act(() => mockChildren.panel?.onOpenSavePhrase());
    act(() => mockPlayer.onLoopCompleted?.());
    expect(reps()).toBe(0);
  });

  it("設定がOFFなら数えず、練習中でなければ何も起きない", () => {
    renderReadyVideo({ pointA: 10, pointB: 20 });
    act(() => mockPlayer.onLoopCompleted?.());
    expect(reps()).toBeUndefined();

    mockSettings.countsLoops = false;
    startPractice();
    act(() => mockPlayer.onLoopCompleted?.());
    expect(reps()).toBe(0);
  });
});
