import { act, renderHook } from "@testing-library/react-native";
import { requestStoreReviewAfterGraduation } from "../../services/requestStoreReview";
import { useStoreReviewOnFocus } from "../useStoreReviewOnFocus";

jest.mock("../../services/requestStoreReview", () => ({ requestStoreReviewAfterGraduation: jest.fn(async () => {}) }));
let mockFocusEffect: () => () => void;
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => () => void) => {
    mockFocusEffect = effect;
  },
}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(requestStoreReviewAfterGraduation).mockClear();
});
afterEach(() => jest.useRealTimers());

it("画面を開いて1秒後に頼み、それまでに離れたら頼まない", () => {
  renderHook(() => useStoreReviewOnFocus());
  const blur = mockFocusEffect();
  act(() => jest.advanceTimersByTime(900));
  blur();
  act(() => jest.advanceTimersByTime(5000));
  expect(requestStoreReviewAfterGraduation).not.toHaveBeenCalled();

  const blurAgain = mockFocusEffect();
  act(() => jest.advanceTimersByTime(1000));
  expect(requestStoreReviewAfterGraduation).toHaveBeenCalledTimes(1);

  const isFocused = jest.mocked(requestStoreReviewAfterGraduation).mock.calls[0][0];
  expect(isFocused()).toBe(true);
  blurAgain();
  expect(isFocused()).toBe(false);
});
