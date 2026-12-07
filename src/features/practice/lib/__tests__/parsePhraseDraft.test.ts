import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import { defaultPhraseDraft, parsePhraseDraft } from "../parsePhraseDraft";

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
