import { willGraduate } from "../progression";
import type { PhraseAttempt } from "@/shared/types/models";

const phrase = { initialBpm: 80, targetBpm: 120 };
function record(day: number, bpm: number, extra: Partial<PhraseAttempt> = {}): PhraseAttempt {
  return { id: `a${day}`, phraseId: "p1", date: new Date(2026, 8, day, 12).toISOString(), bpm, result: "ok", ...extra };
}

describe("willGraduate", () => {
  it.each([
    ["目標ちょうどで弾けた", 120, "ok", true],
    ["目標より1低い", 119, "ok", false],
    ["目標以上だがあやしい", 125, "partial", false],
    ["目標以上だが弾けなかった", 125, "ng", false],
  ] as const)("%s", (_name, bpm, result, expected) => {
    expect(willGraduate(phrase, [record(1, 110)], { bpm, result })).toBe(expected);
  });

  it("既に卒業していれば卒業にしない", () => {
    expect(willGraduate(phrase, [record(1, 120)], { bpm: 125, result: "ok" })).toBe(false);
    expect(willGraduate({ initialBpm: 120, targetBpm: 120 }, [], { bpm: 125, result: "ok" })).toBe(false);
  });

  it("目標に届いた後で基準を置き直していれば、もう一度卒業になる", () => {
    const attempts = [record(1, 120), record(2, 90, { rebased: true })];
    expect(willGraduate(phrase, attempts, { bpm: 120, result: "ok" })).toBe(true);
  });
});
