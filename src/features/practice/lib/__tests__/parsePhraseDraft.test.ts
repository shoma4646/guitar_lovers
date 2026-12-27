import * as fc from "fast-check";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import { normalizeIntegerInput } from "@/shared/lib/parseIntegerInput";
import { BPM_INPUT_ERRORS, defaultPhraseDraft, parsePhraseDraft } from "../parsePhraseDraft";

const valid = { name: "速弾きフレーズ1", currentBpm: "80", targetBpm: "100" };

describe("parsePhraseDraft", () => {
  it("正常な入力なら名前を前後の空白を除いて数値化した値を返す", () => {
    expect(parsePhraseDraft({ ...valid, name: "  速弾き  " })).toEqual({
      ok: true,
      value: { name: "速弾き", currentBpm: 80, targetBpm: 100 },
    });
  });

  it("名前が空なら名前欄のエラー", () => {
    expect(parsePhraseDraft({ ...valid, name: "" })).toEqual({
      ok: false,
      field: "name",
      error: "フレーズの名前を入力してください",
    });
  });

  it("名前が空白だけなら名前欄のエラー", () => {
    expect(parsePhraseDraft({ ...valid, name: "   " })).toEqual({
      ok: false,
      field: "name",
      error: "フレーズの名前を入力してください",
    });
  });

  it.each(["39", "240", "241", "", "abc"])("現在BPMが範囲外(%s)なら現在BPM欄のエラー", (currentBpm) => {
    expect(parsePhraseDraft({ ...valid, currentBpm, targetBpm: "240" })).toEqual({
      ok: false,
      field: "currentBpm",
      error: "現在のBPMは40〜239の範囲で入力してください",
    });
  });

  it.each(["39", "241", ""])("目標BPMが範囲外(%s)なら目標BPM欄のエラー", (targetBpm) => {
    expect(parsePhraseDraft({ ...valid, currentBpm: "40", targetBpm })).toEqual({
      ok: false,
      field: "targetBpm",
      error: "目標BPMは40〜240の範囲で入力してください",
    });
  });

  it("境界値（現在40・目標240、現在239・目標240）は受け付ける", () => {
    expect(parsePhraseDraft({ ...valid, currentBpm: "40", targetBpm: "240" })).toEqual({
      ok: true,
      value: { name: valid.name, currentBpm: 40, targetBpm: 240 },
    });
    expect(parsePhraseDraft({ ...valid, currentBpm: "239", targetBpm: "240" })).toEqual({
      ok: true,
      value: { name: valid.name, currentBpm: 239, targetBpm: 240 },
    });
  });

  it.each([
    ["100", "100"],
    ["100", "90"],
  ])("目標BPMが現在BPM以下(現在%s・目標%s)なら目標BPM欄のエラー", (currentBpm, targetBpm) => {
    expect(parsePhraseDraft({ ...valid, currentBpm, targetBpm })).toEqual({
      ok: false,
      field: "targetBpm",
      error: "目標BPMは現在のBPMより大きい値にしてください",
    });
  });
});

describe("parsePhraseDraft のBPM欄の読み取り", () => {
  it.each([
    ["100.9", "decimal"],
    ["130.5", "decimal"],
    ["120BPM", "unit"],
    ["0x80", "unit"],
    ["1e2", "unit"],
  ] as const)("現在BPMの「%s」は受け付けず、原因どおりのエラーにする", (currentBpm, reason) => {
    expect(parsePhraseDraft({ ...valid, currentBpm, targetBpm: "240" })).toEqual({
      ok: false,
      field: "currentBpm",
      error: BPM_INPUT_ERRORS[reason],
    });
  });

  it.each([
    ["100.9", "decimal"],
    ["130.5", "decimal"],
    ["120BPM", "unit"],
    ["0x80", "unit"],
    ["1e2", "unit"],
  ] as const)("目標BPMの「%s」は受け付けず、原因どおりのエラーにする", (targetBpm, reason) => {
    expect(parsePhraseDraft({ ...valid, currentBpm: "40", targetBpm })).toEqual({
      ok: false,
      field: "targetBpm",
      error: BPM_INPUT_ERRORS[reason],
    });
  });

  it("全角の「１００」「１２０」は100・120として受け付ける", () => {
    expect(parsePhraseDraft({ ...valid, currentBpm: "１００", targetBpm: "１２０" })).toEqual({
      ok: true,
      value: { name: valid.name, currentBpm: 100, targetBpm: 120 },
    });
  });

  it("受け付けた値は入力した数字と一致する整数で、40≦現在≦239・現在<目標≦240を満たす", () => {
    const numericChars = fc.constantFrom(..."0123456789０１２３４５６７８９.,．， eBPMx".split(""));
    const bpmText = fc.oneof(
      fc.string(),
      fc.string({ unit: numericChars, maxLength: 5 }),
      fc.integer({ min: 0, max: 300 }).map(String),
    );
    const withoutLeadingZeros = (text: string) => normalizeIntegerInput(text).replace(/^0+(?=\d)/, "");
    fc.assert(
      fc.property(bpmText, bpmText, (currentBpm, targetBpm) => {
        const result = parsePhraseDraft({ ...valid, currentBpm, targetBpm });
        if (!result.ok) return;
        const value = result.value;
        expect(String(value.currentBpm)).toBe(withoutLeadingZeros(currentBpm));
        expect(String(value.targetBpm)).toBe(withoutLeadingZeros(targetBpm));
        expect(Number.isInteger(value.currentBpm) && Number.isInteger(value.targetBpm)).toBe(true);
        expect(value.currentBpm).toBeGreaterThanOrEqual(BPM_MIN);
        expect(value.currentBpm).toBeLessThanOrEqual(BPM_MAX - 1);
        expect(value.targetBpm).toBeGreaterThan(value.currentBpm);
        expect(value.targetBpm).toBeLessThanOrEqual(BPM_MAX);
      }),
    );
  });
});

describe("defaultPhraseDraft", () => {
  it("名前を入れれば、40〜240の全メトロノーム値で初期値のまま入力チェックを通る", () => {
    for (let metronomeBpm = BPM_MIN; metronomeBpm <= BPM_MAX; metronomeBpm++) {
      const draft = { ...defaultPhraseDraft(metronomeBpm), name: "速弾き" };
      expect({ metronomeBpm, result: parsePhraseDraft(draft).ok }).toEqual({ metronomeBpm, result: true });
    }
  });

  it("名前は空、現在はメトロノームBPM、目標は+20にする", () => {
    expect(defaultPhraseDraft(80)).toEqual({ name: "", currentBpm: "80", targetBpm: "100" });
  });

  it("上限付近では現在を239に抑え、目標を240で頭打ちにする", () => {
    expect(defaultPhraseDraft(240)).toEqual({ name: "", currentBpm: "239", targetBpm: "240" });
    expect(defaultPhraseDraft(230)).toEqual({ name: "", currentBpm: "230", targetBpm: "240" });
  });
});
