import { SILENCE_AUTO_PAUSE_MS, shouldAutoPause } from "../silenceAutoPause";

describe("shouldAutoPause", () => {
  const start = 1_000_000;

  it("無音による自動一時停止までの時間は3分", () => {
    expect(SILENCE_AUTO_PAUSE_MS).toBe(180_000);
  });

  it.each([
    [0, false],
    [SILENCE_AUTO_PAUSE_MS - 1, false],
    [SILENCE_AUTO_PAUSE_MS, true],
    [SILENCE_AUTO_PAUSE_MS + 1, true],
  ])("最後に音を拾ってから %iミリ秒なら %s", (elapsed, expected) => {
    expect(shouldAutoPause(start, start + elapsed)).toBe(expected);
  });
});
