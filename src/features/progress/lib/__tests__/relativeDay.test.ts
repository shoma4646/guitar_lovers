import { formatRelativeDay } from "../relativeDay";

function local(y: number, m: number, d: number, h: number, min = 0): Date {
  return new Date(y, m - 1, d, h, min, 0, 0);
}

describe("formatRelativeDay", () => {
  it("前日23:00の記録を翌日08:00に見ると「昨日」", () => {
    const iso = local(2026, 10, 21, 23).toISOString();
    expect(formatRelativeDay(iso, local(2026, 10, 22, 8))).toBe("昨日");
  });

  it("2日前の記録は経過が48時間未満でも M/D", () => {
    const iso = local(2026, 10, 20, 9).toISOString();
    expect(formatRelativeDay(iso, local(2026, 10, 22, 8))).toBe("10/20");
  });

  it("深夜0:20の記録は、その夜のうちは「今日」、次の夜に見ると「昨日」", () => {
    const iso = local(2026, 10, 22, 0, 20).toISOString();
    expect(formatRelativeDay(iso, local(2026, 10, 22, 3, 59))).toBe("今日");
    expect(formatRelativeDay(iso, local(2026, 10, 22, 23))).toBe("昨日");
  });

  it("当日4:00の記録は「今日」", () => {
    const iso = local(2026, 10, 22, 4).toISOString();
    expect(formatRelativeDay(iso, local(2026, 10, 22, 23, 59))).toBe("今日");
  });

  it("月またぎの前日も「昨日」", () => {
    const iso = local(2026, 10, 31, 22).toISOString();
    expect(formatRelativeDay(iso, local(2026, 11, 1, 7))).toBe("昨日");
  });

  it.each([
    [
      "Europe/Berlin の夏時間が始まる日（23時間）",
      local(2026, 3, 29, 21),
      local(2026, 3, 30, 4, 30),
    ],
    [
      "America/New_York の夏時間が始まる日（23時間）",
      local(2026, 3, 8, 21),
      local(2026, 3, 9, 4, 30),
    ],
    [
      "Europe/Berlin の冬時間に戻る日（25時間）",
      local(2026, 10, 24, 21),
      local(2026, 10, 25, 23, 30),
    ],
    [
      "America/New_York の冬時間に戻る日（25時間）",
      local(2026, 10, 31, 21),
      local(2026, 11, 1, 23, 30),
    ],
  ])("%s をまたいだ前日の記録も「昨日」", (_label, recordedAt, now) => {
    expect(formatRelativeDay(recordedAt.toISOString(), now)).toBe("昨日");
  });
});
