import { previewNextTargetBpm } from "../progression";

describe("previewNextTargetBpm", () => {
  const phrase = { id: "p1", currentBpm: 100, initialBpm: 100, targetBpm: 150 };

  it.each([
    ["ベルリンの25時間の日", new Date(2026, 9, 25, 0, 30)],
    ["ベルリンの23時間の日", new Date(2026, 2, 28, 23, 30)],
    ["ニューヨークの25時間の日", new Date(2026, 10, 1, 0, 30)],
    ["ニューヨークの23時間の日", new Date(2026, 2, 7, 23, 30)],
    ["年末", new Date(2026, 11, 31, 23, 59)],
  ])("%sでも、その日の記録を翌日の目標に反映する", (_label, now) => {
    expect(previewNextTargetBpm(phrase, [], { bpm: 110, result: "ok" }, now)).toBe(115);
  });

  it("initialBpmを持たない古いフレーズでは、到達BPMより遅いテンポで弾けても到達BPMのまま", () => {
    const legacy = { ...phrase, initialBpm: undefined };
    expect(previewNextTargetBpm(legacy, [], { bpm: 90, result: "ok" }, new Date(2026, 8, 24, 12))).toBe(100);
  });
});
