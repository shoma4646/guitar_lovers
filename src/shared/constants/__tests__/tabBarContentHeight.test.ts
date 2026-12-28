import { TAB_BAR_CONTENT_HEIGHT, tabBarContentHeight } from "../layout";

describe("tabBarContentHeight", () => {
  it.each([
    [0.85, TAB_BAR_CONTENT_HEIGHT],
    [1, 56],
    [1.3, 59.9],
    [2, 59.9],
  ])("ラベルが%s倍のとき、中身の高さは%s", (scale, height) => {
    expect(tabBarContentHeight(scale)).toBeCloseTo(height, 5);
  });
});
