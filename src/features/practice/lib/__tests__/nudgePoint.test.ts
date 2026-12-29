import * as fc from "fast-check";
import { isValidLoopRange, nudgePoint } from "../abLoop";

const loop = (pointA: number | null, pointB: number | null) => ({ pointA, pointB, enabled: true });

describe("nudgePoint", () => {
  it("0.1秒刻みの値になり、反対側の点と有効・無効は変えない", () => {
    expect(nudgePoint(loop(12.3, 20), "A", 0.1, 100)).toEqual({ pointA: 12.4, pointB: 20, enabled: true });
    expect(nudgePoint(loop(12.3, 20.000000000000004), "B", -0.1, 100)?.pointB).toBe(19.9);
  });

  it("0秒より前・動画の長さより後・A点とB点の逆転になるならnull", () => {
    expect(nudgePoint(loop(0, 20), "A", -0.1, 100)).toBeNull();
    expect(nudgePoint(loop(12, 100), "B", 0.1, 100)).toBeNull();
    expect(nudgePoint(loop(12, 12.1), "A", 0.1, 100)).toBeNull();
    expect(nudgePoint(loop(12, 12.1), "B", -0.1, 100)).toBeNull();
  });

  it("動画の長さが分からなければ上限なし、区間ができていなければnull", () => {
    expect(nudgePoint(loop(12, 100), "B", 0.1, null)?.pointB).toBe(100.1);
    expect(nudgePoint(loop(12, null), "A", 0.1, null)).toBeNull();
  });

  it("何度動かしても、区間は常に有効で0.1秒刻みのまま", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5000 }),
        fc.integer({ min: 1, max: 5000 }),
        fc.array(fc.tuple(fc.constantFrom("A" as const, "B" as const), fc.constantFrom(-0.1, 0.1)), { maxLength: 50 }),
        (a, length, steps) => {
          const duration = (a + length) / 10 + 1;
          let current = { pointA: a / 10, pointB: (a + length) / 10, enabled: true as boolean };
          for (const [point, delta] of steps) {
            const next = nudgePoint(current, point, delta, duration);
            if (next === null || next.pointA === null || next.pointB === null) continue;
            current = { ...next, pointA: next.pointA, pointB: next.pointB };
            expect(isValidLoopRange(current)).toBe(true);
            expect(current.pointA).toBeGreaterThanOrEqual(0);
            expect(current.pointB).toBeLessThanOrEqual(duration);
            for (const value of [current.pointA, current.pointB]) expect(String(value)).toMatch(/^\d+(\.\d)?$/);
          }
        },
      ),
    );
  });
});
