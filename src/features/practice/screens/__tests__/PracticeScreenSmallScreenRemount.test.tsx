import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { usePracticeStore } from "@/stores/practice";
import type { PracticePhrase } from "@/shared/types/models";
import { PracticeScreen } from "../PracticeScreen";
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

// iPhone SE 第2/3世代相当。作業領域が1画面の基準に足りず、練習前の一覧はスクロールになる
const mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock("react-native-safe-area-context", () => {
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 20, bottom: 0, left: 0, right: 0 }),
  };
});
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: () => {} }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("@/features/practice/components/MetronomeEngine", () => ({ MetronomeEngine: () => null }));
jest.mock("@/features/practice/components/PresetsTab", () => ({ PresetsTab: () => null }));
jest.mock("@/features/practice/components/FavoritesTab", () => ({ FavoritesTab: () => null }));
jest.mock("@/features/practice/components/AddVideoSheet", () => ({ AddVideoSheet: () => null }));
jest.mock("@/features/practice/components/PracticeTimerIndicator", () => ({ PracticeTimerIndicator: () => null }));
jest.mock("@/features/practice/api/useSavePracticePhrase", () => ({
  useSavePracticePhrase: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("@/features/practice/api/useRecordPhraseResult", () => ({
  useRecordPhraseResult: () => ({ mutateAsync: async () => {} }),
}));
jest.mock("@/features/practice/api/useUndoPhraseResult", () => ({
  useUndoPhraseResult: () => ({ mutateAsync: jest.fn(async () => null) }),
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
jest.mock("@/features/practice/hooks/usePausePlayerOnBlur", () => ({ usePausePlayerOnBlur: () => () => false }));
jest.mock("@/features/practice/hooks/useMetronomeSettings", () => ({
  useMetronomeSettings: () => ({ bpm: 85, enabled: false, beatsPerBar: 4 }),
}));
// PracticeTab が毎回の描画で必ず呼ぶフックなので、ここで PracticeTab のマウント回数を数える
const mockTabLifecycle = { mounts: 0 };
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => {
  const { useEffect: mockUseEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    useKeepAwakeWhileFocused: () => {
      mockUseEffect(() => {
        mockTabLifecycle.mounts += 1;
      }, []);
    },
  };
});
jest.mock("@/features/practice/components/VideoPlayerCard", () => ({ VideoPlayerCard: () => null }));
jest.mock("@/features/practice/components/PracticeControlPanel", () => ({ PracticeControlPanel: () => null }));
const mockSessionBar: { onFinish: (() => void) | null } = { onFinish: null };
jest.mock("@/features/practice/components/PracticeSessionBar", () => ({
  PracticeSessionBar: (props: { onFinish: () => void }) => {
    mockSessionBar.onFinish = props.onFinish;
    return null;
  },
}));
type ResultSheetProps = {
  visible: boolean;
  onSubmit: (input: { result: "ok" | "partial" | "ng" }, action: "next" | "finish") => Promise<void>;
};
const mockResultSheet: { props: ResultSheetProps | null } = { props: null };
jest.mock("@/features/practice/components/PhraseResultSheet", () => ({
  PhraseResultSheet: (props: ResultSheetProps) => {
    mockResultSheet.props = props;
    return null;
  },
}));
jest.mock("@/features/practice/components/SavePhraseSheet", () => ({ SavePhraseSheet: () => null }));
jest.mock("@/features/practice/components/TodayPickCard", () => ({ TodayPickCard: () => null }));
jest.mock("@/features/practice/components/TodayPhraseRows", () => ({ TodayPhraseRows: () => null }));
jest.mock("@/features/practice/components/AllPhrasesSheet", () => ({ AllPhrasesSheet: () => null }));

const initialState = usePracticeStore.getState();
let announceSpy: jest.SpyInstance;

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
  mockResultSheet.props = null;
  mockTabLifecycle.mounts = 0;
  mockSessionBar.onFinish = null;
  announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
});

afterEach(() => {
  announceSpy.mockRestore();
});

function startPractice() {
  act(() => {
    usePracticeStore.getState().startPhrasePractice(PHRASE, todayGoalBpm(85));
  });
}

describe.each([
  { label: "高さ667", height: 667, fontScale: 1 },
  { label: "文字サイズ1.3倍", height: 852, fontScale: 1.3 },
])("PracticeScreen（$label で1画面に収まらない端末）", ({ height, fontScale }) => {
  beforeEach(() => {
    mockWindow.height = height;
    mockWindow.fontScale = fontScale;
  });

  it("動画を開いて閉じても、練習タブは作り直されない", () => {
    render(<PracticeScreen />);
    startPractice();
    act(() => {
      usePracticeStore.getState().clearVideo();
    });

    expect(mockTabLifecycle.mounts).toBe(1);
  });

  it("お気に入りタブだけは画面ごとスクロールさせず、下端の知らせを見える位置に保つ", () => {
    render(<PracticeScreen />);
    expect(screen.getByTestId("screen-frame-scroll")).toHaveProp("scrollEnabled", true);

    act(() => usePracticeStore.setState({ practiceSubTab: "favorites" }));

    expect(screen.getByTestId("screen-frame-scroll")).toHaveProp("scrollEnabled", false);
  });

  it("「記録して今日は終わる」で動画を閉じた後も、完了の表示が出る", async () => {
    render(<PracticeScreen />);
    startPractice();
    act(() => {
      mockSessionBar.onFinish?.();
    });
    const props = mockResultSheet.props;
    if (!props?.visible) throw new Error("結果シートが開いていない");

    await act(async () => {
      await props.onSubmit({ result: "ok" }, "finish");
    });

    expect(usePracticeStore.getState().loadedVideoId).toBeNull();
    expect(screen.getByTestId("undo-toast")).toBeOnTheScreen();
  });
});
