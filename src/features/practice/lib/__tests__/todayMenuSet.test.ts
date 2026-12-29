import * as fc from "fast-check";
import { filterOpenMenuEntries, pickNextMenuEntry, todayMenuCounts } from "../afterResult";
import { buildTodayMenu, pickExtraEntry, pickTodayPick, resolveCurrentBpm, TODAY_MENU_SIZE } from "../progression";
import { pickReminderPhrase } from "@/features/reminder/lib/reminderMessage";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";

const NOW = new Date(2026, 8, 20, 21, 0);

function phraseOf(id: string, order: number, overrides: Partial<PracticePhrase> = {}): PracticePhrase {
  const savedAt = new Date(2026, 8, 1, 0, order).toISOString();
  return {
    id,
    videoId: "abc123def45",
    videoTitle: "動画",
    name: id,
    startSec: 0,
    endSec: 10,
    initialBpm: 100,
    targetBpm: 120,
    playbackRate: 1,
    createdAt: savedAt,
    updatedAt: savedAt,
    ...overrides,
  };
}

let nextId = 0;
function record(phraseId: string, day: number, hour: number, bpm: number, result: PhraseAttempt["result"]): PhraseAttempt {
  nextId += 1;
  return { id: `r${nextId}`, phraseId, date: new Date(2026, 8, day, hour).toISOString(), bpm, result };
}

const setIds = (menu: ReturnType<typeof buildTodayMenu>) =>
  menu.filter((entry) => entry.isInTodaySet).map((entry) => entry.phrase.id).sort();

describe("今日の分", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it("片方を達成したあとにもう片方を遅いBPMで記録しても、完了数は減らず、今日の1本は未達成のフレーズになる", () => {
    const phrases = [phraseOf("A", 0), phraseOf("B", 1, { initialBpm: 105 })];
    const afterA = [record("A", 20, 19, 100, "ok")];
    expect(todayMenuCounts(buildTodayMenu(phrases, afterA, NOW))).toEqual({ total: 2, completed: 1, remaining: 1 });

    const menu = buildTodayMenu(phrases, [...afterA, record("B", 20, 20, 100, "ok")], NOW);
    expect(todayMenuCounts(menu)).toEqual({ total: 2, completed: 1, remaining: 1 });
    expect(pickTodayPick(menu)?.phrase.id).toBe("B");
  });

  it("未卒業が12本あっても先頭の3本だけが入り、3本終えたら4本目へは進まない", () => {
    const phrases = Array.from({ length: 12 }, (_, i) => phraseOf(`p${i}`, i));
    const before = buildTodayMenu(phrases, [], NOW);
    expect(setIds(before)).toEqual(["p0", "p1", "p2"]);
    expect(todayMenuCounts(before)).toEqual({ total: 3, completed: 0, remaining: 3 });

    const menu = buildTodayMenu(phrases, ["p0", "p1", "p2"].map((id) => record(id, 20, 10, 100, "ok")), NOW);
    expect(setIds(menu)).toEqual(["p0", "p1", "p2"]);
    expect(pickNextMenuEntry(menu, "p2")).toBeUndefined();
    expect(pickTodayPick(menu)).toBeUndefined();
    expect(pickExtraEntry(menu)?.phrase.id).toBe("p3");
  });

  it.each<PhraseAttempt["result"]>(["ok", "partial"])(
    "今日の分だけを毎日練習して%sを記録し続けても、未記録のフレーズに順番が回る",
    (result) => {
      const phrases = Array.from({ length: 8 }, (_, i) => phraseOf(`p${i}`, i, { targetBpm: 240 }));
      const attempts: PhraseAttempt[] = [];
      const seen = new Set<string>();
      for (let day = 2; day <= 12; day += 1) {
        const menu = buildTodayMenu(phrases, attempts, new Date(2026, 8, day, 9));
        for (const entry of menu.filter((e) => e.isInTodaySet)) {
          seen.add(entry.phrase.id);
          attempts.push(record(entry.phrase.id, day, 10, entry.today.targetBeforeToday, result));
        }
      }
      expect(seen.size).toBe(8);
    },
  );

  it("終えたフレーズを当日にアーカイブしても、次のフレーズは繰り上がらない", () => {
    const phrases = Array.from({ length: 4 }, (_, i) => phraseOf(`p${i}`, i));
    const attempts = ["p0", "p1", "p2"].map((id) => record(id, 20, 10, 100, "ok"));
    const archived = phrases.map((p) => (p.id === "p1" ? { ...p, archivedAt: NOW.toISOString() } : p));

    const menu = buildTodayMenu(archived, attempts, NOW);
    expect(menu.map((entry) => entry.phrase.id)).not.toContain("p1");
    expect(todayMenuCounts(menu)).toEqual({ total: 2, completed: 2, remaining: 0 });
    expect(setIds(buildTodayMenu(archived, attempts, new Date(2026, 8, 21, 9)))).toEqual(["p0", "p2", "p3"]);
  });

  it("今日の分を終えても、リマインドは翌日の先頭になるフレーズを選ぶ", () => {
    jest.useFakeTimers({ now: NOW });
    const phrases = [phraseOf("A", 0), phraseOf("B", 1)];
    const attempts = [record("A", 20, 10, 100, "ok"), record("B", 20, 11, 100, "ok")];
    expect(pickReminderPhrase(phrases, attempts)?.id).toBe("A");
    expect(pickTodayPick(buildTodayMenu(phrases, attempts, new Date(2026, 8, 21, 20)))?.phrase.id).toBe("A");
  });

  it("深夜0:20に終えたフレーズは、次の夜には残りの本数と次の1本の候補に入る", () => {
    const attempts = [
      { ...record("A", 21, 0, 100, "ok"), date: new Date(2026, 8, 21, 0, 20).toISOString() },
    ];
    const menuAt = (hour: number) => buildTodayMenu([phraseOf("A", 0)], attempts, new Date(2026, 8, 21, hour));

    expect(todayMenuCounts(menuAt(3)).remaining).toBe(0);
    expect(todayMenuCounts(menuAt(23)).remaining).toBe(1);
    expect(filterOpenMenuEntries(menuAt(23)).map((entry) => entry.phrase.id)).toEqual(["A"]);
  });

  const bpm = fc.integer({ min: 40, max: 240 });
  const recordArb = fc.record({
    phrase: fc.nat({ max: 5 }),
    day: fc.integer({ min: 10, max: 20 }),
    hour: fc.integer({ min: 4, max: 20 }),
    bpm,
    result: fc.constantFrom<PhraseAttempt["result"]>("ok", "partial", "ng"),
  });
  const caseArb = fc.record({
    specs: fc.array(fc.record({ initialBpm: bpm, targetBpm: bpm }), { minLength: 1, maxLength: 6 }),
    records: fc.array(recordArb, { maxLength: 15 }),
    added: recordArb,
  });

  it("当日の記録を1件足しても、今日の分は入れ替わらず、完了数は減らない", () => {
    fc.assert(
      fc.property(caseArb, fc.boolean(), ({ specs, records, added }, wantsRebase) => {
        const phrases = specs.map((spec, i) => phraseOf(`p${i}`, i, spec));
        const attempts = records.map((r) => record(`p${r.phrase}`, r.day, r.hour, r.bpm, r.result));
        const before = buildTodayMenu(phrases, attempts, NOW);
        const target = before.find((entry) => entry.phrase.id === `p${added.phrase}`);
        const canRebase =
          target !== undefined &&
          target.priority !== "graduated" &&
          added.result === "ok" &&
          added.bpm < resolveCurrentBpm(target.phrase, target.attempts);
        const attempt: PhraseAttempt = {
          ...record(`p${added.phrase}`, 20, added.hour, added.bpm, added.result),
          ...(wantsRebase && canRebase ? { rebased: true } : { goalBpm: target?.today.targetBeforeToday }),
        };
        const after = buildTodayMenu(phrases, [...attempts, attempt], NOW);

        expect(setIds(after)).toEqual(setIds(before));
        expect(todayMenuCounts(after).completed).toBeGreaterThanOrEqual(todayMenuCounts(before).completed);
      }),
      { numRuns: 500 },
    );
  });

  it("残りの本数・今日の1本・行の集合が食い違わない", () => {
    fc.assert(
      fc.property(caseArb, ({ specs, records }) => {
        const phrases = specs.map((spec, i) => phraseOf(`p${i}`, i, spec));
        const attempts = records.map((r) => record(`p${r.phrase}`, r.day, r.hour, r.bpm, r.result));
        const menu = buildTodayMenu(phrases, attempts, NOW);
        const open = filterOpenMenuEntries(menu);
        const counts = todayMenuCounts(menu);

        expect(counts.total).toBeLessThanOrEqual(TODAY_MENU_SIZE);
        expect(counts.remaining).toBe(open.length);
        expect(pickTodayPick(menu)).toBe(open[0]);
        for (const entry of open) {
          expect(entry).toMatchObject({ isInTodaySet: true, today: { reached: false } });
          expect(entry.priority).not.toBe("graduated");
        }
      }),
      { numRuns: 300 },
    );
  });
});
