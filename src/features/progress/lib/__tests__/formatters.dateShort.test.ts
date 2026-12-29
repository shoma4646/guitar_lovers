import { formatDateShort } from "../formatters";

describe("formatDateShort", () => {
  it("深夜0:20の記録は、弾いていた前の日の日付で表示する", () => {
    expect(formatDateShort(new Date(2026, 10, 1, 0, 20).toISOString())).toBe("10/31");
    expect(formatDateShort(new Date(2026, 10, 1, 4, 0).toISOString())).toBe("11/1");
  });
});
