import { renderHook } from "@testing-library/react-native";
import { Platform } from "react-native";
import { useFitsOneScreen } from "../useFitsOneScreen";

let mockWindow = { width: 360, height: 800, scale: 3, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 0, left: 0, right: 0 }),
}));

const originalOS = Platform.OS;

afterEach(() => {
  Platform.OS = originalOS;
});

function fits(os: typeof Platform.OS, height: number, fontScale: number): boolean {
  Platform.OS = os;
  mockWindow = { ...mockWindow, height, fontScale };
  return renderHook(() => useFitsOneScreen()).result.current;
}

describe("useFitsOneScreen: タブバーの高さが文字サイズで伸びる分を作業領域から引く", () => {
  // 上の余白24＋タブバー56＋必要な作業領域680
  const EXACT_HEIGHT = 760;

  it("標準の文字サイズなら、ちょうどの高さで収まる", () => {
    expect(fits("android", EXACT_HEIGHT, 1)).toBe(true);
    expect(fits("ios", EXACT_HEIGHT, 1)).toBe(true);
  });

  it("Androidで文字を大きくすると、ちょうどの高さでは収まらない。iOSはラベルが大きくならないため変わらない", () => {
    expect(fits("android", EXACT_HEIGHT, 1.1)).toBe(false);
    expect(fits("android", EXACT_HEIGHT + 2, 1.1)).toBe(true);
    expect(fits("ios", EXACT_HEIGHT, 1.1)).toBe(true);
  });
});
