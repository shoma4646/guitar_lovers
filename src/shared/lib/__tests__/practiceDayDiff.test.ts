import * as fc from "fast-check";
import { diffPracticeDays, practiceDateOf } from "../practiceDay";

describe("diffPracticeDays", () => {
  it("経過時間ではなく練習日の差を返す", () => {
    expect(diffPracticeDays(new Date(2026, 9, 26, 23, 0), new Date(2026, 9, 27, 8, 0))).toBe(1);
    expect(diffPracticeDays(new Date(2026, 9, 27, 4, 0), new Date(2026, 9, 28, 3, 59))).toBe(0);
    expect(diffPracticeDays(new Date(2026, 9, 27, 8, 0), new Date(2026, 9, 26, 23, 0))).toBe(-1);
  });

  it("夏時間の切り替え日（25時間・23時間の日）をまたいでも1日は1日として数える", () => {
    expect(diffPracticeDays(new Date(2026, 9, 19, 4, 0), new Date(2026, 9, 25, 23, 30))).toBe(6);
    expect(diffPracticeDays(new Date(2026, 9, 26, 4, 0), new Date(2026, 10, 1, 23, 30))).toBe(6);
    expect(diffPracticeDays(new Date(2026, 2, 23, 4, 0), new Date(2026, 2, 29, 23, 30))).toBe(6);
  });

  it("同じ練習日どうしなら0、練習日を n 日進めると n になる", () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date(2000, 0, 1), max: new Date(2099, 11, 31), noInvalidDate: true }),
        fc.integer({ min: -400, max: 400 }),
        fc.integer({ min: 4, max: 27 }),
        (from, n, hour) => {
          const day = practiceDateOf(from);
          const to = new Date(day.getFullYear(), day.getMonth(), day.getDate() + n, hour, 0, 0, 0);
          expect(diffPracticeDays(from, to)).toBe(n);
        },
      ),
    );
  });
});
