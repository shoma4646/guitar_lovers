import { act, render } from "@testing-library/react-native";
import Practice from "@/app/(tabs)/practice";
import Progress from "@/app/(tabs)/progress";
import Tuner from "@/app/(tabs)/tuner";
import { usePracticeStore } from "@/stores/practice";

const mockMounted = jest.fn();
const mockUseStoreReview = jest.fn();
function mockScreen() {
  const { useEffect: mockUseEffect } = jest.requireActual<typeof import("react")>("react");
  return function MockScreen() {
    mockUseEffect(() => {
      mockMounted();
    }, []);
    return null;
  };
}
jest.mock("@/features/review/hooks/useStoreReviewOnFocus", () => ({
  useStoreReviewOnFocus: () => mockUseStoreReview(),
}));
jest.mock("@/features/practice/screens/PracticeScreen", () => ({ PracticeScreen: mockScreen() }));
jest.mock("@/features/progress/screens/ProgressScreen", () => ({ ProgressScreen: mockScreen() }));
jest.mock("@/features/tuner/screens/TunerScreen", () => ({ TunerScreen: mockScreen() }));

it.each([
  ["練習", Practice],
  ["進捗", Progress],
  ["チューナー", Tuner],
])("全てのデータを消すと、%sタブの画面を作り直して画面内の選択も捨てる", (_label, Tab) => {
  mockMounted.mockClear();
  render(<Tab />);
  act(() => usePracticeStore.getState().resetAll());
  expect(mockMounted).toHaveBeenCalledTimes(2);
});

it.each([
  ["練習", Practice, true],
  ["進捗", Progress, true],
  ["チューナー", Tuner, false],
])("%sタブでストア評価のお願いを扱うか", (_label, Tab, expected) => {
  mockUseStoreReview.mockClear();
  render(<Tab />);
  expect(mockUseStoreReview.mock.calls.length > 0).toBe(expected);
});
