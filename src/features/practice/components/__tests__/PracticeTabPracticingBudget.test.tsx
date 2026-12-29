import { act, render, screen, within } from "@testing-library/react-native";
import { ScrollView, StyleSheet } from "react-native";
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
const mockWindow = { width: 393, height: 852, scale: 3, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: () => {} }));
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
let mockPhrases: PracticePhrase[] = [];
jest.mock("@/features/practice/api/usePracticePhrases", () => ({
  usePracticePhrases: () => ({ data: mockPhrases }),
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
let mockPlayerMountCount = 0;
let mockPlayerCompact: boolean | null = null;
jest.mock("../VideoPlayerCard", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    VideoPlayerCard: ({ compact }: { compact: boolean }) => {
      mockPlayerCompact = compact;
      useEffect(() => {
        mockPlayerMountCount += 1;
      }, []);
      return null;
    },
  };
});
let mockPanelCompact: boolean | null = null;
jest.mock("../PracticeControlPanel", () => ({
  PracticeControlPanel: ({ compact }: { compact: boolean }) => {
    mockPanelCompact = compact;
    return null;
  },
}));
jest.mock("../PracticeSessionBar", () => {
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  return { PracticeSessionBar: () => <View testID="practice-session-bar" /> };
});
jest.mock("../PhraseResultSheet", () => ({ PhraseResultSheet: () => null }));
jest.mock("../SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));

const initialState = usePracticeStore.getState();

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
  mockWindow.height = 852;
  mockPhrases = [];
  mockPlayerMountCount = 0;
});

function startPractice() {
  act(() => {
    usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(85));
  });
}

describe("PracticeTab の練習中の高さ予算（標準の文字サイズ）", () => {
  it("iPhone 15 Pro 相当（高さ852・上下inset 59/34）の練習中は、上側だけをスクロールさせ練習中バーを下端に固定する", () => {
    startPractice();
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    const scroll = screen.getByTestId("practice-overflow-scroll");
    expect(scroll.props.scrollEnabled).toBe(true);
    expect(within(scroll).getByRole("button", { name: "メニューを開く" })).toBeTruthy();
    expect(within(scroll).queryByTestId("practice-session-bar")).toBeNull();
    expect(screen.getByTestId("practice-session-bar")).toBeTruthy();
  });

  it("同じ端末でも練習中でなく動画を開いているだけなら、今までどおり上側をスクロールさせない", () => {
    act(() => {
      usePracticeStore.getState().loadVideo(PHRASE.videoId, PHRASE.videoTitle);
    });
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    expect(screen.getByRole("button", { name: "メニューを開く" })).toBeTruthy();
    expect(screen.getByTestId("practice-overflow-scroll").props.scrollEnabled).toBe(false);
    expect(screen.queryByTestId("practice-session-bar")).toBeNull();
  });

  it("動画の保存済みフレーズの行が出ていれば、高さ852ではスクロールでき、高さ932ではスクロールさせない", () => {
    mockPhrases = [PHRASE];
    act(() => {
      usePracticeStore.getState().loadVideo(PHRASE.videoId, PHRASE.videoTitle);
    });
    const { rerender } = render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    expect(screen.getByTestId("video-phrase-shortcuts")).toBeTruthy();
    expect(screen.getByTestId("practice-overflow-scroll").props.scrollEnabled).toBe(true);

    mockWindow.height = 932;
    rerender(<PracticeTab onOpenAddVideo={jest.fn()} />);
    expect(screen.getByTestId("practice-overflow-scroll").props.scrollEnabled).toBe(false);
  });

  it("Pro Max 相当（高さ932）の練習中は、今までどおり上側をスクロールさせない", () => {
    mockWindow.height = 932;
    startPractice();
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    expect(screen.getByTestId("practice-overflow-scroll").props.scrollEnabled).toBe(false);
    expect(screen.getByTestId("practice-session-bar")).toBeTruthy();
  });

  it("高さ852で準備済みの動画のまま練習を始めて終えても、動画プレイヤーは作り直されない", () => {
    act(() => {
      usePracticeStore.getState().loadVideo(PHRASE.videoId, PHRASE.videoTitle);
      usePracticeStore.getState().markPlayerReady(120);
    });
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    expect(mockPlayerMountCount).toBe(1);

    startPractice();
    expect(mockPlayerMountCount).toBe(1);
    act(() => {
      usePracticeStore.getState().setActivePhrasePractice(null);
    });
    expect(mockPlayerMountCount).toBe(1);
  });
});

describe("PracticeTab の低い画面での詰めた表示", () => {
  // 上下inset 59/34とタブバー56を引いた作業領域が660を下回る高さ
  const SHORT_HEIGHT = 808;

  it.each([
    ["低い画面の練習中", SHORT_HEIGHT, true, true],
    ["低い画面でも、練習中でなく動画を開いているだけ", SHORT_HEIGHT, false, false],
    ["高さ852の練習中", 852, true, false],
  ])("%s（高さ%s）では、動画・操作パネル・見出しをそろって詰めるかが期待どおりになる", (_name, height, practicing, expected) => {
    mockWindow.height = height;
    if (practicing) startPractice();
    else act(() => usePracticeStore.getState().loadVideo(PHRASE.videoId, PHRASE.videoTitle));
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    expect(mockPlayerCompact).toBe(expected);
    expect(mockPanelCompact).toBe(expected);
    expect(StyleSheet.flatten(screen.getByTestId("practice-video-header").props.style).minHeight).toBe(
      expected ? 44 : 48,
    );
  });

  it("詰めるのは作業領域が660を下回ったときから", () => {
    mockWindow.height = 809;
    startPractice();
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    expect(mockPlayerCompact).toBe(false);
  });

  function layoutScroll(frameHeight: number, ...contentHeights: number[]) {
    const { props } = screen.getByTestId("practice-overflow-scroll");
    act(() => {
      props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 393, height: frameHeight } } });
      contentHeights.forEach((height) => props.onContentSizeChange(393, height));
    });
  }

  it("1画面に収まる高さ932の練習中は、スクロールバーを出さない", () => {
    const flash = jest.spyOn(ScrollView.prototype, "flashScrollIndicators").mockImplementation(() => {});
    mockWindow.height = 932;
    startPractice();
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    expect(screen.getByTestId("practice-overflow-scroll").props).toMatchObject({
      showsVerticalScrollIndicator: false,
      persistentScrollbar: false,
    });
    layoutScroll(600, 900);
    expect(flash).not.toHaveBeenCalled();
    flash.mockRestore();
  });

  it("スクロールバーを出し、中身が表示領域を超えたときに一度だけ見せる", () => {
    const flash = jest.spyOn(ScrollView.prototype, "flashScrollIndicators").mockImplementation(() => {});
    startPractice();
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);

    const scroll = screen.getByTestId("practice-overflow-scroll");
    expect(scroll.props).toMatchObject({ showsVerticalScrollIndicator: true, persistentScrollbar: true });
    layoutScroll(600, 600);
    expect(flash).not.toHaveBeenCalled();
    layoutScroll(600, 900, 880);
    expect(flash).toHaveBeenCalledTimes(1);
    flash.mockRestore();
  });
});

describe("PracticeTab の上側スクロールが無効に戻るときの位置", () => {
  let scrollToSpy: jest.SpyInstance;

  beforeEach(() => {
    scrollToSpy = jest.spyOn(ScrollView.prototype, "scrollTo");
  });

  afterEach(() => {
    scrollToSpy.mockRestore();
  });

  it("高さ852で練習中にスクロールできる状態から練習を終えると、上側を先頭へアニメーションなしで戻す", () => {
    startPractice();
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    expect(screen.getByTestId("practice-overflow-scroll").props.scrollEnabled).toBe(true);
    scrollToSpy.mockClear();

    act(() => {
      usePracticeStore.getState().setActivePhrasePractice(null);
    });

    expect(screen.getByTestId("practice-overflow-scroll").props.scrollEnabled).toBe(false);
    expect(scrollToSpy).toHaveBeenCalledTimes(1);
    expect(scrollToSpy).toHaveBeenCalledWith({ y: 0, animated: false });
  });

  it("スクロールできる状態のまま再描画されても、スクロール位置は動かさない", () => {
    startPractice();
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    scrollToSpy.mockClear();

    act(() => {
      usePracticeStore.getState().incrementCompletedReps();
    });

    expect(screen.getByTestId("practice-overflow-scroll").props.scrollEnabled).toBe(true);
    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it("Pro Max 相当（高さ932）で練習を始めて終えるなど、スクロールできない状態のままならスクロール位置は動かさない", () => {
    mockWindow.height = 932;
    startPractice();
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    scrollToSpy.mockClear();

    act(() => {
      usePracticeStore.getState().setActivePhrasePractice(null);
    });

    expect(screen.getByTestId("practice-overflow-scroll").props.scrollEnabled).toBe(false);
    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it("練習を始めてスクロールできる状態になるときは、スクロール位置は動かさない", () => {
    act(() => {
      usePracticeStore.getState().loadVideo(PHRASE.videoId, PHRASE.videoTitle);
    });
    render(<PracticeTab onOpenAddVideo={jest.fn()} />);
    scrollToSpy.mockClear();

    startPractice();

    expect(screen.getByTestId("practice-overflow-scroll").props.scrollEnabled).toBe(true);
    expect(scrollToSpy).not.toHaveBeenCalled();
  });
});
