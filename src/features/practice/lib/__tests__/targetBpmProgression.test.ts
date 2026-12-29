import * as fc from "fast-check";
import {
  buildTodayMenu,
  previewNextTargetBpm,
  resolveCurrentBpm,
  resolveGraduatedAt,
  resolveTodayProgress,
} from "../progression";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import { buildReminderMessage } from "@/features/reminder/lib/reminderMessage";
import { summarizePhraseProgress } from "@/features/progress/lib/phraseProgress";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";

type Result = PhraseAttempt["result"];

function makePhrase(initialBpm: number, targetBpm: number): PracticePhrase {
  return {
    id: "p1",
    videoId: "dQw4w9WgXcQ",
    videoTitle: "動画",
    name: "フレーズ",
    startSec: 10,
    endSec: 20,
    initialBpm,
    targetBpm,
    playbackRate: 1,
    createdAt: at(0, 0).toISOString(),
    updatedAt: at(0, 0).toISOString(),
  };
}

/** 1日目を9月1日とした、端末ローカルの日時 */
function at(day: number, hour: number, minute = 0): Date {
  return new Date(2026, 8, day, hour, minute);
}

let nextId = 0;
function record(date: Date, bpm: number, result: Result, rebased?: true): PhraseAttempt {
  nextId += 1;
  return { id: `a${nextId}`, phraseId: "p1", date: date.toISOString(), bpm, result, ...(rebased && { rebased }) };
}

function targetOn(phrase: PracticePhrase, attempts: PhraseAttempt[], day: number): number {
  return buildTodayMenu([phrase], attempts, at(day, 12))[0].today.targetBeforeToday;
}

const bpmArb = fc.integer({ min: BPM_MIN, max: BPM_MAX });
const rangeArb = fc
  .tuple(bpmArb, bpmArb)
  .filter(([a, b]) => a !== b)
  .map(([a, b]) => ({ initialBpm: Math.min(a, b), targetBpm: Math.max(a, b) }));
const recordArb = fc.record({
  bpm: bpmArb,
  result: fc.constantFrom<Result>("ok", "partial", "ng"),
  hour: fc.integer({ min: 0, max: 23 }),
});

describe("目標BPMの進み方", () => {
  it.each<[string, number, Result]>([
    ["95で弾けた（流し弾き）", 95, "ok"],
    ["100であやしい", 100, "partial"],
    ["105で弾けなかった（先取りの失敗）", 105, "ng"],
  ])("今日の目標を達成したあとに%sを記録しても、翌日の目標は+5される", (_label, bpm, result) => {
    const phrase = makePhrase(100, 140);
    const attempts = [record(at(1, 10), 100, "ok"), record(at(1, 11), bpm, result)];

    expect(targetOn(phrase, attempts, 2)).toBe(105);
    expect(buildReminderMessage({ phrase, phraseAttempts: attempts, fireAt: at(2, 20) }).body).toContain("今日は105");
  });

  it("達成しなかった日が続いても、目標は達成した時点から下がらない", () => {
    const phrase = makePhrase(100, 140);
    const attempts = [
      record(at(1, 10), 100, "ok"),
      record(at(2, 10), 105, "ng"),
      record(at(3, 10), 100, "ok"),
    ];
    expect([2, 3, 4].map((day) => targetOn(phrase, attempts, day))).toEqual([105, 105, 105]);
  });

  it("どんな記録でも、達成した翌日は+5以上に進み（目標BPMで頭打ち）、前日より下がらない", () => {
    fc.assert(
      fc.property(
        rangeArb,
        fc.array(fc.array(recordArb, { maxLength: 4 }), { minLength: 1, maxLength: 10 }),
        ({ initialBpm, targetBpm }, days) => {
          const phrase = makePhrase(initialBpm, targetBpm);
          const attempts = days.flatMap((records, i) =>
            records.map((r) => record(at(i + 1, r.hour), r.bpm, r.result)),
          );
          for (let day = 1; day <= days.length; day += 1) {
            const { targetBeforeToday, reached, todayBestOkBpm } = resolveTodayProgress(phrase, attempts.filter((a) => Date.parse(a.date) < at(day + 1, 0).getTime()), at(day, 12));
            const next = targetOn(phrase, attempts.filter((a) => Date.parse(a.date) < at(day + 1, 0).getTime()), day + 1);
            if (reached && todayBestOkBpm !== undefined) {
              const expected = Math.max(todayBestOkBpm, Math.min(todayBestOkBpm + 5, targetBpm));
              expect(next).toBe(expected);
            } else {
              expect(next).toBe(targetBeforeToday);
            }
            expect(next).toBeGreaterThanOrEqual(targetBeforeToday);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it("毎日その日の目標で弾ければ、+5の刻みで進んで目標BPMの日に卒業する", () => {
    fc.assert(
      fc.property(rangeArb, fc.array(recordArb, { maxLength: 3 }), ({ initialBpm, targetBpm }, extras) => {
        const phrase = makePhrase(initialBpm, targetBpm);
        const attempts: PhraseAttempt[] = [];
        // 1日目は保存時のBPMで弾くため、+5の回数に1日を足した日に卒業する
        const graduationDay = Math.ceil((targetBpm - initialBpm) / 5) + 1;
        for (let day = 1; day <= graduationDay; day += 1) {
          expect(resolveGraduatedAt(phrase, attempts)).toBeUndefined();
          const goal = targetOn(phrase, attempts, day);
          attempts.push(record(at(day, 9), goal, "ok"));
          for (const extra of extras) {
            attempts.push(record(at(day, 10), Math.min(extra.bpm, goal), extra.result));
          }
        }
        expect(resolveGraduatedAt(phrase, attempts)).toBe(at(graduationDay, 9).toISOString());
      }),
      { numRuns: 200 },
    );
  });

  it("当日にメトロノームを上げて弾けても、「前回」は今日の目標を上回らない", () => {
    const phrase = makePhrase(100, 120);
    const attempts = [record(at(1, 8), 100, "ok"), record(at(1, 12), 110, "ok")];

    expect(resolveTodayProgress(phrase, attempts, at(1, 20))).toMatchObject({
      reachedBeforeToday: 100,
      targetBeforeToday: 100,
      todayBestOkBpm: 110,
      reached: true,
    });
    expect(targetOn(phrase, attempts, 2)).toBe(115);
  });
});

describe("目標BPMを引き上げたあとの目標", () => {
  /** 毎日その日の目標で弾けて卒業するまでの記録。記録には、そのとき出していた目標を残す */
  function graduate(phrase: PracticePhrase): { attempts: PhraseAttempt[]; graduationDay: number } {
    const attempts: PhraseAttempt[] = [];
    let day = 0;
    while (resolveGraduatedAt(phrase, attempts) === undefined) {
      day += 1;
      const goalBpm = targetOn(phrase, attempts, day);
      attempts.push({ ...record(at(day, 9), goalBpm, "ok"), goalBpm });
    }
    return { attempts, graduationDay: day };
  }

  it("端数で卒業したフレーズでも、当日の「今日完了」は消えず、翌日は卒業したBPMの+5になる", () => {
    const { attempts, graduationDay } = graduate(makePhrase(92, 120));
    const raised = makePhrase(92, 130);

    expect(resolveTodayProgress(raised, attempts, at(graduationDay, 12))).toMatchObject({
      targetBeforeToday: 120,
      reached: true,
    });
    expect(targetOn(raised, attempts, graduationDay + 1)).toBe(125);
  });

  it("どの開始BPM・目標BPMでも、引き上げた翌日は卒業したBPMの+5になる", () => {
    fc.assert(
      fc.property(rangeArb, fc.integer({ min: 1, max: 60 }), ({ initialBpm, targetBpm }, raise) => {
        const { attempts, graduationDay } = graduate(makePhrase(initialBpm, targetBpm));
        const raisedTargetBpm = Math.min(targetBpm + raise, BPM_MAX);
        const raised = makePhrase(initialBpm, raisedTargetBpm);

        expect(resolveTodayProgress(raised, attempts, at(graduationDay, 12)).reached).toBe(true);
        expect(targetOn(raised, attempts, graduationDay + 1)).toBe(Math.min(targetBpm + 5, raisedTargetBpm));
      }),
      { numRuns: 200 },
    );
  });
});

describe("到達BPMの基準の置き直し", () => {
  const phrase = makePhrase(120, 140);

  it("90で弾けた記録を基準にすると、その日は完了になり、翌日の目標は95になる", () => {
    const now = at(3, 10);
    const attempts = [record(at(1, 10), 90, "ok"), record(at(2, 10), 120, "ng")];
    expect(previewNextTargetBpm(phrase, attempts, { bpm: 90, result: "ok", rebased: true }, now)).toBe(95);

    const recorded = [...attempts, record(now, 90, "ok", true)];
    expect(resolveCurrentBpm(phrase, recorded)).toBe(90);
    expect(resolveTodayProgress(phrase, recorded, at(3, 12))).toMatchObject({
      reachedBeforeToday: 90,
      targetBeforeToday: 90,
      todayBestOkBpm: 90,
      reached: true,
    });
    expect(targetOn(phrase, recorded, 4)).toBe(95);
    expect(buildReminderMessage({ phrase, phraseAttempts: recorded, fireAt: at(4, 20) }).body).toContain("今日は95");
    expect(summarizePhraseProgress(phrase, recorded)).toMatchObject({
      startBpm: 90,
      currentBpm: 90,
      progressRatio: 0,
      reachedAt: now.toISOString(),
    });
  });

  it("基準にしなければ、到達BPMも翌日の目標も変わらない", () => {
    const attempts = [record(at(1, 10), 90, "ok")];
    expect(resolveCurrentBpm(phrase, attempts)).toBe(120);
    expect(targetOn(phrase, attempts, 2)).toBe(120);
  });

  it("同じ日の置き直す前の記録は、今日の最高BPMに入れない", () => {
    const attempts = [record(at(1, 9), 120, "ok"), record(at(1, 10), 90, "ok", true)];
    expect(resolveTodayProgress(phrase, attempts, at(1, 12))).toMatchObject({
      targetBeforeToday: 90,
      todayBestOkBpm: 90,
      reached: true,
    });
  });

  it("卒業日と到達日は、置き直したあとの記録から決める", () => {
    const attempts = [record(at(1, 10), 125, "ok"), record(at(2, 10), 90, "ok", true)];
    const lowered = { ...phrase, targetBpm: 110 };
    expect(resolveGraduatedAt(lowered, attempts)).toBeUndefined();

    const again = [...attempts, record(at(9, 10), 125, "ok")];
    expect(resolveGraduatedAt(lowered, again)).toBe(at(9, 10).toISOString());
    expect(summarizePhraseProgress(phrase, again).reachedAt).toBe(at(9, 10).toISOString());
  });

  it("「弾けた」以外の記録に付いた印は使わない", () => {
    const attempts = [record(at(1, 10), 90, "ng", true)];
    expect(resolveCurrentBpm(phrase, attempts)).toBe(120);
  });

  it("置き直した記録を取り消すと、元の到達BPMと目標に戻る", () => {
    const before = [record(at(1, 10), 125, "ok")];
    const rebased = record(at(2, 10), 90, "ok", true);
    expect(resolveCurrentBpm(phrase, [...before, rebased])).toBe(90);
    expect(resolveCurrentBpm(phrase, before)).toBe(125);
    expect(targetOn(phrase, before, 3)).toBe(130);
  });

  it("どんな記録のあとでも、到達BPMは置き直したBPMになり、毎日目標どおり弾けば+5ずつ進む", () => {
    fc.assert(
      fc.property(
        rangeArb,
        fc.array(recordArb, { maxLength: 6 }),
        bpmArb,
        ({ initialBpm, targetBpm }, records, bpm) => {
          fc.pre(bpm < targetBpm);
          const target = makePhrase(initialBpm, targetBpm);
          const attempts = records.map((r, i) => record(at(i + 1, r.hour), r.bpm, r.result));
          const rebasedDay = records.length + 1;
          attempts.push(record(at(rebasedDay, 9), bpm, "ok", true));

          expect(resolveCurrentBpm(target, attempts)).toBe(bpm);
          expect(resolveGraduatedAt(target, attempts)).toBeUndefined();
          for (let step = 1; step <= 4; step += 1) {
            const expected = Math.min(bpm + 5 * step, targetBpm);
            const goal = targetOn(target, attempts, rebasedDay + step);
            expect(goal).toBe(expected);
            attempts.push(record(at(rebasedDay + step, 9), goal, "ok"));
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
