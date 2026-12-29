import { msUntilNextPracticeDay, practiceDateOf, practiceDayToDate, toPracticeDay } from "../practiceDay";

describe("practiceDay", () => {
  it("朝3:59までは前の日、4:00からはその日の練習日になる", () => {
    expect(toPracticeDay(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
    expect(toPracticeDay(new Date(2026, 0, 6, 0, 0))).toBe("2026-01-05");
    expect(toPracticeDay(new Date(2026, 0, 6, 3, 59, 59, 999))).toBe("2026-01-05");
    expect(toPracticeDay(new Date(2026, 0, 6, 4, 0))).toBe("2026-01-06");
  });

  it("月初・年初の深夜は、前の月・前の年の最後の日になる", () => {
    expect(toPracticeDay(new Date(2026, 2, 1, 1, 0))).toBe("2026-02-28");
    expect(toPracticeDay(new Date(2027, 0, 1, 1, 0))).toBe("2026-12-31");
  });

  it("練習日から戻した Date は同じ練習日になる", () => {
    expect(toPracticeDay(practiceDayToDate("2026-10-23"))).toBe("2026-10-23");
  });

  it("練習日の曜日は、深夜なら前日の曜日になる", () => {
    // 2026-10-19 は月曜
    expect(practiceDateOf(new Date(2026, 9, 20, 0, 20)).getDay()).toBe(1);
    expect(practiceDateOf(new Date(2026, 9, 20, 4, 0)).getDay()).toBe(2);
  });

  it("次のローカル4:00までのミリ秒を返す", () => {
    expect(msUntilNextPracticeDay(new Date(2026, 9, 22, 3, 59, 0))).toBe(60_000);
    expect(msUntilNextPracticeDay(new Date(2026, 9, 22, 4, 0, 0))).toBe(24 * 60 * 60_000);
  });
});
