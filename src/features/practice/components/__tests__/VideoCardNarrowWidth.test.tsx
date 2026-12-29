import { Image, StyleSheet } from "react-native";
import { render, screen, within } from "@testing-library/react-native";
import { FavoritesTab } from "../FavoritesTab";
import { PresetsTab } from "../PresetsTab";
import { SCREEN_HORIZONTAL_PADDING } from "@/shared/constants/layout";

/** カードの右端にある再生・お気に入りの丸の幅 */
const BUTTON_WIDTH = 40;

const mockWindow = { width: 375, height: 812, scale: 3, fontScale: 1 };
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock("@/features/practice/api/usePracticeSettings", () => ({
  usePracticeSettings: () => ({ settings: { loopGapSec: 0, countsLoops: true }, updateSettings: jest.fn() }),
}));
jest.mock("@/features/practice/api/useVideoPresets", () => ({
  useVideoPresets: () => ({
    data: [
      {
        id: "preset-1",
        videoId: "abc123def45",
        title: "初心者向けコード練習 - G, C, D chord",
        category: "chord",
      },
    ],
  }),
}));
jest.mock("@/features/practice/api/useRecentVideos", () => ({
  useRecentVideos: () => ({
    data: [{ videoId: "rrrrrrrrrr1", title: "最近の動画", lastWatchedAt: "2026-10-26T12:00:00.000Z" }],
  }),
}));
jest.mock("@/features/practice/api/useFavoriteVideos", () => ({
  useFavoriteVideos: () => ({
    data: [{ id: "f1", videoId: "ffffffffff1", title: "お気に入りの動画", addedAt: "2026-10-26T12:00:00.000Z" }],
  }),
}));
jest.mock("@/features/practice/api/useEditRecentVideos", () => ({
  useEditRecentVideos: () => ({ mutate: jest.fn() }),
}));
jest.mock("@/features/practice/api/useToggleFavoriteVideo", () => ({
  useToggleFavoriteVideo: () => ({ mutate: jest.fn() }),
}));
jest.mock("@/features/practice/hooks/useConfirmPhraseSwitch", () => ({
  useConfirmPhraseSwitch: () => jest.fn(),
}));

type CardMetrics = {
  padding: unknown;
  gap: unknown;
  thumb: unknown;
  thumbHeight: unknown;
  fontSize: unknown;
  lineHeight: unknown;
};

/** 動画名から、そのカードの余白・間隔・サムネの幅・タイトルの文字サイズを読み取る */
function cardMetrics(title: string): CardMetrics {
  const card = screen.getByRole("button", { name: new RegExp(`^${title}を再生`) });
  const cardStyle = StyleSheet.flatten(card.props.style);
  const thumbStyle = StyleSheet.flatten(within(card).UNSAFE_getByType(Image).props.style);
  const titleStyle = StyleSheet.flatten(within(card).getByText(title).props.style);
  return {
    padding: cardStyle.padding,
    gap: cardStyle.gap,
    thumb: thumbStyle.width,
    thumbHeight: thumbStyle.height,
    fontSize: titleStyle.fontSize,
    lineHeight: titleStyle.lineHeight,
  };
}

const NARROW: CardMetrics = { padding: 12, gap: 12, thumb: 80, thumbHeight: 45, fontSize: 16, lineHeight: 20 };
const REGULAR: CardMetrics = { padding: 16, gap: 16, thumb: 96, thumbHeight: 54, fontSize: 18, lineHeight: 22 };

describe.each([
  ["メニュー集", () => render(<PresetsTab />), ["初心者向けコード練習 - G, C, D chord"]],
  ["お気に入り", () => render(<FavoritesTab />), ["最近の動画", "お気に入りの動画"]],
] as const)("%sの動画カードの寸法", (_tab, renderTab, titles) => {
  it.each([344, 359, 360, 375, 390, 393])("幅%iではタイトル欄を広げるため、サムネ・余白・文字を小さくする", (width) => {
    mockWindow.width = width;
    renderTab();

    for (const title of titles) {
      expect(cardMetrics(title)).toEqual(NARROW);
    }
  });

  it.each([320, 343, 344, 359, 360, 375, 390, 393, 394, 402, 430])("幅%iで、タイトル欄は1行に全角9文字以上入る", (width) => {
    mockWindow.width = width;
    renderTab();

    for (const title of titles) {
      const { padding, gap, thumb, fontSize } = cardMetrics(title);
      const titleWidth =
        width - 2 * SCREEN_HORIZONTAL_PADDING - 2 * Number(padding) - 2 * Number(gap) - Number(thumb) - BUTTON_WIDTH;
      expect(titleWidth / Number(fontSize)).toBeGreaterThanOrEqual(9);
    }
  });

  it.each([394, 402, 430])("幅%iでは通常の寸法", (width) => {
    mockWindow.width = width;
    renderTab();

    for (const title of titles) {
      expect(cardMetrics(title)).toEqual(REGULAR);
    }
  });

  it.each([320, 375, 390])("幅%iでも、サムネは YouTubeのサムネと同じ16:9の枠で、切り抜かずに全体を出す", (width) => {
    mockWindow.width = width;
    renderTab();

    for (const title of titles) {
      const card = screen.getByRole("button", { name: new RegExp(`^${title}を再生`) });
      const thumb = within(card).UNSAFE_getByType(Image);
      const { width: thumbWidth, height: thumbHeight } = StyleSheet.flatten(thumb.props.style);
      expect(Number(thumbWidth) / Number(thumbHeight)).toBeCloseTo(16 / 9, 2);
      expect(thumb.props.resizeMode).toBe("cover");
    }
  });
});
