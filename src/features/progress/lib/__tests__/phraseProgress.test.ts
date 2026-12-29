import { summarizePhraseProgress } from "../phraseProgress";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";

function makePhrase(overrides: Partial<PracticePhrase> = {}): PracticePhrase {
  return {
    id: "p1",
    videoId: "vid",
    videoTitle: "曲",
    name: "速弾きフレーズ1",
    startSec: 10,
    endSec: 20,
    initialBpm: 70,
    targetBpm: 110,
    playbackRate: 1.0,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-05T00:00:00.000Z",
    ...overrides,
  };
}

function makeAttempt(overrides: Partial<PhraseAttempt> = {}): PhraseAttempt {
  return {
    id: "a1",
    phraseId: "p1",
    date: "2026-08-01T00:00:00.000Z",
    bpm: 70,
    result: "ok",
    ...overrides,
  };
}

describe("summarizePhraseProgress", () => {
  it("練習結果が無ければ保存時のBPMが開始BPMと現在BPMになり、達成率と上昇幅は0になる", () => {
    const result = summarizePhraseProgress(makePhrase(), []);
    expect(result).toMatchObject({ startBpm: 70, currentBpm: 70, progressRatio: 0, gainBpm: 0 });
  });

  it("開始BPMは保存時のBPMで、記録の内容では変わらない", () => {
    const attempts = [
      makeAttempt({ id: "a1", date: "2026-08-01T00:00:00.000Z", bpm: 60 }),
      makeAttempt({ id: "a2", date: "2026-08-03T00:00:00.000Z", bpm: 80 }),
    ];
    expect(summarizePhraseProgress(makePhrase(), attempts).startBpm).toBe(70);
  });

  it("上昇幅は現在BPMから開始BPMを引いた値になり、開始と目標の中間なら達成率は0.5になる", () => {
    const result = summarizePhraseProgress(makePhrase(), [makeAttempt({ bpm: 90 })]);
    expect(result.gainBpm).toBe(20);
    expect(result.progressRatio).toBeCloseTo(0.5);
  });

  it("保存時のBPMより速くても、弾けなかった記録では現在BPMも上昇幅も変わらない", () => {
    const result = summarizePhraseProgress(makePhrase(), [makeAttempt({ bpm: 90, result: "ng" })]);
    expect(result).toMatchObject({ currentBpm: 70, gainBpm: 0 });
  });

  it("現在BPMが目標を超えていても達成率は1でクランプされる", () => {
    expect(summarizePhraseProgress(makePhrase(), [makeAttempt({ bpm: 120 })]).progressRatio).toBe(1);
  });

  it("目標BPMが開始BPM以下でも0除算せず、達成率は1になる", () => {
    expect(summarizePhraseProgress(makePhrase({ initialBpm: 90, targetBpm: 90 }), []).progressRatio).toBe(1);
    expect(summarizePhraseProgress(makePhrase({ initialBpm: 90, targetBpm: 70 }), []).progressRatio).toBe(1);
  });

  it("未卒業ならgraduatedAtはundefined", () => {
    expect(summarizePhraseProgress(makePhrase(), []).graduatedAt).toBeUndefined();
  });

  it("目標BPMに到達していればgraduatedAtに到達日時が入る", () => {
    const attempts = [makeAttempt({ bpm: 110, date: "2026-08-07T00:00:00.000Z" })];
    expect(summarizePhraseProgress(makePhrase(), attempts).graduatedAt).toBe("2026-08-07T00:00:00.000Z");
  });

  it("reachedAtは今の到達BPMで初めて弾けた日時で、同じBPMや遅いBPMの記録を足しても変わらない", () => {
    const attempts = [
      makeAttempt({ id: "slow", bpm: 80, date: "2026-08-12T00:00:00.000Z" }),
      makeAttempt({ id: "again", bpm: 90, date: "2026-08-11T00:00:00.000Z" }),
      makeAttempt({ id: "first", bpm: 90, date: "2026-08-10T00:00:00.000Z" }),
    ];
    expect(summarizePhraseProgress(makePhrase(), attempts).reachedAt).toBe("2026-08-10T00:00:00.000Z");
  });

  it("保存時のBPMのままなら、reachedAtはフレーズの日時になる", () => {
    const attempts = [makeAttempt({ bpm: 70, date: "2026-08-10T00:00:00.000Z" })];
    expect(summarizePhraseProgress(makePhrase(), attempts).reachedAt).toBe("2026-08-05T00:00:00.000Z");
  });
});
