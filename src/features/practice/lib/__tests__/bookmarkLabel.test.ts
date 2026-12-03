import { nextBookmarkLabel } from "../bookmarkLabel";

describe("nextBookmarkLabel", () => {
  it("ブックマークが無ければ「ブックマーク 1」", () => {
    expect(nextBookmarkLabel([])).toBe("ブックマーク 1");
  });

  it("件数ではなく、いまある名前の最大番号＋1にする", () => {
    expect(nextBookmarkLabel([{ label: "ブックマーク 2" }, { label: "ブックマーク 3" }])).toBe("ブックマーク 4");
  });

  it("「ブックマーク N」形式以外の名前と名前の無いものは番号の計算から除く", () => {
    expect(
      nextBookmarkLabel([{ label: "サビ" }, { label: undefined }, { label: "ブックマーク 2x" }, { label: "ブックマーク 1" }]),
    ).toBe("ブックマーク 2");
  });
});
