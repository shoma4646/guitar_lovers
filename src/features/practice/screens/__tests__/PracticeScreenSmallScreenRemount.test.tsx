import { act, fireEvent, render, screen } from "@testing-library/react-native";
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
  currentBpm: 80,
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
jest.mock("@/features/practice/components/MetronomeEngine", () => ({ MetronomeEngine: () => null }));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));
// フォーカス中にマウントされている間だけ効果を保つ。アンマウントでクリーンアップが走るのは実物と同じ
jest.mock("expo-router", () => {
  const { useEffect: mockUseEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    useRouter: () => ({ push: jest.fn() }),
    useFocusEffect: (effect: () => void | (() => void)) => mockUseEffect(effect, [effect]),
  };
});

const mockTabLifecycle = { mounts: 0 };
// 実物の PracticeTab と同じく、ブラー（アンマウント）でメトロノームを止め、完了表示を自前の state で持つ
jest.mock("@/features/practice/components/PracticeTab", () => {
  const { Pressable, Text } = jest.requireActual<typeof import("react-native")>("react-native");
  const { useEffect: mockUseEffect, useState: mockUseState } = jest.requireActual<typeof import("react")>("react");
  const { useStopMetronomeOnBlur } = jest.requireActual<
    typeof import("@/features/practice/hooks/useStopMetronomeOnBlur")
  >("@/features/practice/hooks/useStopMetronomeOnBlur");
  const { usePracticeStore: mockStore } = jest.requireActual<typeof import("@/stores/practice")>("@/stores/practice");
  return {
    PracticeTab: function MockPracticeTab() {
      useStopMetronomeOnBlur();
      const [finished, setFinished] = mockUseState(false);
      mockUseEffect(() => {
        mockTabLifecycle.mounts += 1;
      }, []);
      return (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setFinished(true);
              mockStore.getState().clearVideo();
            }}
          >
            <Text>記録して今日は終わる</Text>
          </Pressable>
          {finished && <Text testID="practice-finish-notice">記録しました</Text>}
        </>
      );
    },
  };
});
jest.mock("@/features/practice/components/PresetsTab", () => ({ PresetsTab: () => null }));
jest.mock("@/features/practice/components/FavoritesTab", () => ({ FavoritesTab: () => null }));
jest.mock("@/features/practice/components/AddVideoSheet", () => ({ AddVideoSheet: () => null }));
jest.mock("@/features/practice/components/PracticeTimerIndicator", () => ({ PracticeTimerIndicator: () => null }));

const initialState = usePracticeStore.getState();

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
  mockTabLifecycle.mounts = 0;
  mockWindow.height = 667;
  mockWindow.fontScale = 1;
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

  it("メトロノームをONにしてからフレーズを始めても、メトロノームはONのまま", () => {
    render(<PracticeScreen />);
    act(() => {
      usePracticeStore.getState().setMetronomeEnabled(true);
    });
    startPractice();

    expect(usePracticeStore.getState().metronomeEnabled).toBe(true);
  });

  it("「記録して今日は終わる」で動画を閉じた後も、完了の表示が残る", () => {
    render(<PracticeScreen />);
    startPractice();
    fireEvent.press(screen.getByRole("button", { name: "記録して今日は終わる" }));

    expect(usePracticeStore.getState().loadedVideoId).toBeNull();
    expect(screen.getByTestId("practice-finish-notice")).toBeOnTheScreen();
  });
});
