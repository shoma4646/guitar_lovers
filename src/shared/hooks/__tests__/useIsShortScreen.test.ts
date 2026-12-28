import { renderHook } from "@testing-library/react-native";
import { useIsShortScreen } from "../useIsShortScreen";

let mockWindow = { width: 375, height: 0, scale: 3, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}));

function isShort(height: number, fontScale = 1): boolean {
  mockWindow = { ...mockWindow, height, fontScale };
  return renderHook(() => useIsShortScreen()).result.current;
}

describe("useIsShortScreen", () => {
  // 上下の余白44/34＋タブバー56＋作業領域660
  const EXACT_HEIGHT = 794;

  it("上下の余白とタブバーを引いた作業領域が660を下回ると、詰める必要がある", () => {
    expect(isShort(EXACT_HEIGHT)).toBe(false);
    expect(isShort(EXACT_HEIGHT - 1)).toBe(true);
  });

  it("元から収まる高さ812の端末は対象にせず、文字を大きくしていても変わらない", () => {
    expect(isShort(812)).toBe(false);
    expect(isShort(812, 2)).toBe(false);
  });
});
