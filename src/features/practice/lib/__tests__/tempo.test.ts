import * as fc from "fast-check";
import { addTap, MIN_TAPS, stepBpm, tempoFromTaps } from "../tempo";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";

describe("stepBpm", () => {
  it("deltaぶんBPMを増減する", () => {
    expect(stepBpm(120, 1)).toBe(121);
    expect(stepBpm(120, -1)).toBe(119);
  });

  it("上限を超えないようクランプする", () => {
    expect(stepBpm(BPM_MAX, 1)).toBe(BPM_MAX);
  });

  it("下限を下回らないようクランプする", () => {
    expect(stepBpm(BPM_MIN, -1)).toBe(BPM_MIN);
  });
});

/** 間隔の一覧どおりに叩いたときの、残った時刻の一覧 */
function tapWith(intervals: number[]): number[] {
  let now = 1_000;
  return intervals.reduce(
    (taps, interval) => {
      now += interval;
      return addTap(taps, now);
    },
    addTap([], now),
  );
}

describe("タップテンポ", () => {
  it("3回目までは値を出さず、4回目で出す", () => {
    expect(tempoFromTaps(tapWith([500, 500]))).toBeNull();
    expect(tempoFromTaps(tapWith([500, 500, 500]))).toBe(120);
  });

  it("一定の間隔で4回以上叩けば、そのテンポになる", () => {
    fc.assert(
      fc.property(fc.integer({ min: 40, max: 240 }), fc.integer({ min: MIN_TAPS - 1, max: 20 }), (bpm, count) => {
        const tempo = tempoFromTaps(tapWith(Array.from({ length: count }, () => 60_000 / bpm)));
        expect(tempo).toBeCloseTo(bpm, 6);
      }),
    );
  });

  it("1回叩き損ねても、値はほとんど動かない", () => {
    expect(tempoFromTaps(tapWith([500, 500, 900, 500, 500]))).toBe(120);
  });

  it("2秒を超えて空いたら数え直し、ちょうど2秒なら続ける", () => {
    expect(tapWith([500, 500, 2_001])).toHaveLength(1);
    expect(tapWith([500, 500, 2_000])).toHaveLength(4);
  });

  it("途中からテンポを変えて叩き続けると、新しいテンポに追従する", () => {
    expect(tempoFromTaps(tapWith([...Array(10).fill(1_000), ...Array(7).fill(500)]))).toBe(120);
  });

  it("同じ時刻に続けて届いても、無限大の値を出さない", () => {
    expect(tempoFromTaps(tapWith([0, 0, 0]))).toBeNull();
  });
});
