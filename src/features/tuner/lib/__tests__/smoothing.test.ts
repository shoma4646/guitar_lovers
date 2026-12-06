import * as fc from "fast-check";
import { createPitchSmoother } from "../smoothing";

describe("createPitchSmoother", () => {
  it("信頼度が閾値未満の値は捨てる", () => {
    const smoother = createPitchSmoother({ minClarity: 0.9 });
    expect(smoother.push(110, 0.5)).toBeNull();
  });

  it("音域外の値は捨てる", () => {
    const smoother = createPitchSmoother({ minHz: 60, maxHz: 1200 });
    expect(smoother.push(20, 1)).toBeNull();
    expect(smoother.push(5000, 1)).toBeNull();
  });

  it("直近windowSize件の中央値を返す", () => {
    const smoother = createPitchSmoother({ windowSize: 3 });
    smoother.push(100, 1);
    smoother.push(150, 1);
    expect(smoother.push(110, 1)).toBe(110);
    expect(smoother.push(105, 1)).toBe(110);
  });

  it("単発のノイズは中央値で吸収される", () => {
    const smoother = createPitchSmoother({ windowSize: 5 });
    [110, 110, 110, 110].forEach((hz) => smoother.push(hz, 1));
    expect(smoother.push(220, 1)).toBe(110);
  });

  it("無効値がmaxMisses未満なら直前の値を保持する", () => {
    const smoother = createPitchSmoother({ maxMisses: 3 });
    smoother.push(110, 1);
    expect(smoother.push(0, 0)).toBe(110);
    expect(smoother.push(0, 0)).toBe(110);
  });

  it("無効値がmaxMisses回続いたらnullに戻る", () => {
    const smoother = createPitchSmoother({ maxMisses: 2 });
    smoother.push(110, 1);
    smoother.push(0, 0);
    expect(smoother.push(0, 0)).toBeNull();
    expect(smoother.push(165, 1)).toBe(165);
  });

  it("maxMisses回無効が続いてnullに戻った後、有効値が来たら即座に窓が再開して値を返す", () => {
    const smoother = createPitchSmoother({ maxMisses: 2, windowSize: 3 });
    smoother.push(110, 1);
    smoother.push(0, 0);
    expect(smoother.push(0, 0)).toBeNull();
    expect(smoother.push(0, 0)).toBeNull();
    expect(smoother.push(165, 1)).toBe(165);
    expect(smoother.push(170, 1)).toBe(167.5);
  });

  it("maxMisses回で窓を空にした後も、記憶時間内は最後の中央値からの1オクターブ上を捨てる", () => {
    const smoother = createPitchSmoother({ maxMisses: 3, octaveMemoryMs: 1000 });
    smoother.push(110, 1, 0);
    smoother.push(220, 1, 100);
    smoother.push(220, 1, 200);
    expect(smoother.push(220, 1, 300)).toBeNull();
    expect(smoother.push(220, 1, 1000)).toBeNull();
    expect(smoother.push(220, 1, 1001)).toBe(220);
  });

  it("直前の中央値からちょうど1オクターブ上へ飛んだ値は無効として直前値を保持する", () => {
    const smoother = createPitchSmoother({ maxMisses: 3, windowSize: 3 });
    smoother.push(196, 1);
    smoother.push(196, 1);
    expect(smoother.push(392, 1)).toBe(196);
    expect(smoother.push(391, 1)).toBe(196);
    expect(smoother.push(393, 1)).toBeNull();
  });

  it("直前の中央値からちょうど1オクターブ下へ飛んだ値も無効として直前値を保持する", () => {
    const smoother = createPitchSmoother({ maxMisses: 3, windowSize: 3 });
    smoother.push(147, 1);
    smoother.push(147, 1);
    expect(smoother.push(73.5, 1)).toBe(147);
    expect(smoother.push(73.5, 1)).toBe(147);
    expect(smoother.push(73.5, 1)).toBeNull();
  });

  it("有効と外れが交互に来る間（減衰中の弦）は無音に落とさない", () => {
    const smoother = createPitchSmoother();
    const results = Array.from({ length: 16 }, (_, i) => smoother.push(82.41, i % 2 === 0 ? 0.95 : 0.85));
    expect(results).toEqual(Array(16).fill(82.41));
  });

  it("外れが maxMisses 回連続しない限り、最初の有効値の後は null を返さない", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.array(fc.tuple(fc.double({ min: 100, max: 190, noNaN: true }), fc.nat()), { minLength: 1, maxLength: 50 }),
        (maxMisses, chunks) => {
          const smoother = createPitchSmoother({ maxMisses });
          return chunks.every(([hz, missSeed]) => {
            if (smoother.push(hz, 1) === null) return false;
            const misses = missSeed % maxMisses;
            return Array.from({ length: misses }).every(() => smoother.push(0, 0) !== null);
          });
        },
      ),
    );
  });

  it("オクターブ以外の跳躍（別の弦へ移った）は通常どおり採用する", () => {
    const smoother = createPitchSmoother({ windowSize: 3 });
    smoother.push(196, 1);
    smoother.push(196, 1);
    smoother.push(247, 1);
    smoother.push(247, 1);
    expect(smoother.push(247, 1)).toBe(247);
  });

  it("既定値では信頼度0.9未満と60〜1200Hz外を捨て、3回連続で無音に戻る", () => {
    const smoother = createPitchSmoother();
    expect(smoother.push(110, 0.89)).toBeNull();
    expect(smoother.push(59, 1)).toBeNull();
    expect(smoother.push(1201, 1)).toBeNull();
    expect(smoother.push(110, 0.9)).toBe(110);
    smoother.push(0, 0);
    smoother.push(0, 0);
    expect(smoother.push(0, 0)).toBeNull();
  });

  it("resetで窓が空になる", () => {
    const smoother = createPitchSmoother();
    smoother.push(110, 1);
    smoother.reset();
    expect(smoother.push(220, 1)).toBe(220);
  });
});
