import type { PhraseAttempt } from "@/shared/types/models";
import { resolvePlaybackRate } from "../progression";

const phrase = { playbackRate: 0.5 } as const;

function attempt(day: number, playbackRate?: PhraseAttempt["playbackRate"]): PhraseAttempt {
  const date = new Date(2026, 9, day, 12).toISOString();
  return { id: `a${day}`, phraseId: "p1", date, bpm: 80, result: "ng", ...(playbackRate ? { playbackRate } : {}) };
}

describe("resolvePlaybackRate", () => {
  it("記録が無ければ保存時の速度", () => {
    expect(resolvePlaybackRate(phrase, [])).toBe(0.5);
  });

  it("記録があれば、並び順によらず最後の記録の速度", () => {
    expect(resolvePlaybackRate(phrase, [attempt(3, 0.75), attempt(5, 1), attempt(4, 1.25)])).toBe(1);
  });

  it("速度を残していない古い記録だけなら保存時の速度", () => {
    expect(resolvePlaybackRate(phrase, [attempt(3), attempt(4)])).toBe(0.5);
  });
});
