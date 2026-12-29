import { renderHook } from "@testing-library/react-native";
import { MIN_ONE_SCREEN_BUDGET_WHILE_PRACTICING } from "@/shared/constants/layout";
import { useWideScreenVideoMaxHeight } from "../useWideScreenVideoMaxHeight";

const mockWindow = { width: 1280, height: 800, scale: 2, fontScale: 1 };
const mockInsets = { top: 24, bottom: 24, left: 0, right: 0 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => mockInsets }));

function maxHeightAt(width: number, height: number) {
  Object.assign(mockWindow, { width, height });
  return renderHook(() => useWideScreenVideoMaxHeight(MIN_ONE_SCREEN_BUDGET_WHILE_PRACTICING)).result.current;
}

it.each([375, 393, 440])("スマートフォンの幅%iでは、低い画面でも上限を付けない", (width) => {
  expect(maxHeightAt(width, 667)).toBeUndefined();
});

it("広い画面では、作業領域がぴったりのときにスマートフォンの動画の高さとし、余りと不足をそのまま動画の高さに回す", () => {
  const exactHeight = MIN_ONE_SCREEN_BUDGET_WHILE_PRACTICING + 56 + 48;
  expect(maxHeightAt(590, exactHeight)).toBe(248);
  expect(maxHeightAt(590, exactHeight + 30)).toBe(278);
  expect(maxHeightAt(1280, exactHeight - 44)).toBe(204);
});
