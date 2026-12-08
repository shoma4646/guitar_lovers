import * as fc from "fast-check";
import { LONG_SESSION_SECONDS, MAX_SESSION_SECONDS } from "@/shared/constants/practiceSession";
import { MANUAL_MINUTES_ERRORS, parseManualMinutes } from "../manualSessionMinutes";

describe("parseManualMinutes", () => {
  it.each([
    ["30", 30],
    [" 45 ", 45],
    ["030", 30],
    ["１５", 15],
    ["1440", 1440],
  ])("「%s」は %i 分として受け付ける", (input, minutes) => {
    expect(parseManualMinutes(input)).toMatchObject({ ok: true, minutes });
  });

  it.each(["1.5", "0.5", "30.5", "1,5", "１．５", ".5", "5."])("小数の「%s」は小数のエラーにする", (input) => {
    expect(parseManualMinutes(input)).toEqual({ ok: false, error: MANUAL_MINUTES_ERRORS.decimal });
  });

  it.each(["90分", "90 分", "90min", "１５分"])("単位付きの「%s」は単位のエラーにする", (input) => {
    expect(parseManualMinutes(input)).toEqual({ ok: false, error: MANUAL_MINUTES_ERRORS.unit });
  });

  it.each(["", "   ", "0", "00", "abc", "-5"])("「%s」は未入力のエラーにする", (input) => {
    expect(parseManualMinutes(input)).toEqual({ ok: false, error: MANUAL_MINUTES_ERRORS.empty });
  });

  it("1日の分数を1分でも超えると記録できないエラーにする", () => {
    expect(parseManualMinutes(String(MAX_SESSION_SECONDS / 60 + 1))).toEqual({
      ok: false,
      error: MANUAL_MINUTES_ERRORS.tooLong,
    });
    expect(parseManualMinutes("1441")).toEqual({ ok: false, error: MANUAL_MINUTES_ERRORS.tooLong });
  });

  it("タイマーと同じ長時間の境目（180分）から確認が要る", () => {
    const longMinutes = LONG_SESSION_SECONDS / 60;
    expect(longMinutes).toBe(180);
    expect(parseManualMinutes(String(longMinutes - 1))).toMatchObject({ ok: true, needsConfirm: false });
    expect(parseManualMinutes(String(longMinutes))).toMatchObject({ ok: true, needsConfirm: true });
  });

  it("受け付けた値は必ず1以上1日の分数以下の整数で、入力した数字と一致する", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const result = parseManualMinutes(input);
        if (!result.ok) return;
        expect(Number.isInteger(result.minutes)).toBe(true);
        expect(result.minutes).toBeGreaterThanOrEqual(1);
        expect(result.minutes).toBeLessThanOrEqual(MAX_SESSION_SECONDS / 60);
        expect(result.needsConfirm).toBe(result.minutes * 60 >= LONG_SESSION_SECONDS);
      }),
    );
    fc.assert(
      fc.property(fc.integer({ min: 1, max: MAX_SESSION_SECONDS / 60 }), (minutes) => {
        expect(parseManualMinutes(String(minutes))).toMatchObject({ ok: true, minutes });
      }),
    );
  });
});
