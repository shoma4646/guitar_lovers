import * as fc from "fast-check";
import { normalizeIntegerInput, parseIntegerInput } from "../parseIntegerInput";

describe("parseIntegerInput", () => {
  it.each([
    ["30", 30],
    [" 45 ", 45],
    ["030", 30],
    ["１００", 100],
  ])("「%s」は %i として受け付ける", (input, value) => {
    expect(parseIntegerInput(input)).toEqual({ ok: true, value });
  });

  it.each(["1.5", "100.9", "1,5", "１．５", ".5", "5."])("「%s」は小数として弾く", (input) => {
    expect(parseIntegerInput(input)).toEqual({ ok: false, reason: "decimal" });
  });

  it.each(["90分", "90 分", "120BPM", "0x80", "1e2", "１５分"])("「%s」は単位付きとして弾く", (input) => {
    expect(parseIntegerInput(input)).toEqual({ ok: false, reason: "unit" });
  });

  it.each(["", "   ", "abc", "-5", "+5"])("「%s」は未入力として弾く", (input) => {
    expect(parseIntegerInput(input)).toEqual({ ok: false, reason: "empty" });
  });

  it("受け付けた値は整数で、半角化した入力の数字と一致する", () => {
    const numericChars = fc.constantFrom(..."0123456789０１２３４５６７８９.,．， eBPMx-+".split(""));
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.string({ unit: numericChars })), (input) => {
        const result = parseIntegerInput(input);
        if (!result.ok) return;
        expect(Number.isInteger(result.value)).toBe(true);
        expect(String(result.value)).toBe(normalizeIntegerInput(input).replace(/^0+(?=\d)/, ""));
      }),
    );
  });
});
