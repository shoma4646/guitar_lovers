import { buildTodayMenu, pickTodayPick, resolveGraduatedAt } from "@/features/practice/lib/progression";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import { rebuildReachedState } from "../reachedState";

const PHRASE: PracticePhrase = {
  id: "p",
  videoId: "abc123def45",
  videoTitle: "テスト動画",
  name: "イントロ",
  startSec: 10,
  endSec: 20,
  initialBpm: 100,
  currentBpm: 125,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-05T00:00:00.000Z",
};

function attempt(day: number, bpm: number, result: PhraseAttempt["result"] = "ok"): PhraseAttempt {
  return { id: `a${day}`, phraseId: "p", date: `2026-09-0${day}T00:00:00.000Z`, bpm, result };
}

describe("rebuildReachedState", () => {
  it("開始100・目標120で100の後の125を取り消すと、到達BPMは100に戻り、未卒業で今日の1本の候補に戻る", () => {
    const remaining = [attempt(2, 100)];

    const rebuilt = rebuildReachedState(PHRASE, remaining);

    expect(rebuilt.currentBpm).toBe(100);
    expect(resolveGraduatedAt(rebuilt, remaining)).toBeUndefined();
    const menu = buildTodayMenu([rebuilt], remaining, new Date("2026-09-06T03:00:00.000Z"));
    expect(pickTodayPick(menu)?.phrase.id).toBe("p");
  });

  it.each([
    { label: "記録が残っていなければ保存時のBPMと保存日時", remaining: [], bpm: 100, updatedAt: PHRASE.createdAt },
    {
      label: "弾けた記録の最大値と、それに初めて達した日時（順不同の入力）",
      remaining: [attempt(4, 110), attempt(3, 110), attempt(2, 105)],
      bpm: 110,
      updatedAt: "2026-09-03T00:00:00.000Z",
    },
    {
      label: "あやしい・弾けなかった記録と、保存時より遅い記録は数えない",
      remaining: [attempt(2, 118, "partial"), attempt(3, 119, "ng"), attempt(4, 90)],
      bpm: 100,
      updatedAt: PHRASE.createdAt,
    },
  ])("$label に戻す", ({ remaining, bpm, updatedAt }) => {
    expect(rebuildReachedState(PHRASE, remaining)).toMatchObject({ currentBpm: bpm, updatedAt });
  });

  it("到達BPMが変わらなければ、更新日時も含めてそのまま返す", () => {
    expect(rebuildReachedState(PHRASE, [attempt(2, 125)])).toBe(PHRASE);
  });

  it("保存時のBPMが無い古いフレーズは、到達BPMを上書きしない", () => {
    const { initialBpm: _initialBpm, ...legacy } = PHRASE;

    expect(rebuildReachedState(legacy, [attempt(2, 100)])).toBe(legacy);
  });

  it("保存済みの卒業日時は、未到達に戻れば消し、到達したままなら残す", () => {
    const graduated = { ...PHRASE, currentBpm: 130, graduatedAt: "2026-09-04T00:00:00.000Z" };

    expect("graduatedAt" in rebuildReachedState(graduated, [attempt(2, 110)])).toBe(false);
    expect(rebuildReachedState(graduated, [attempt(2, 120)]).graduatedAt).toBe(graduated.graduatedAt);
  });
});
