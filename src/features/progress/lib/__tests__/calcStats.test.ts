import { calcStats } from "../calcStats";
import type { PhraseAttempt, PracticeSession } from "@/shared/types/models";

/** 水曜の夜 */
const NOW = new Date(2026, 9, 21, 22, 30);

function daysAgoIso(n: number, hour = 12): string {
  const d = new Date(NOW);
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

function makeSession(date: string, duration: number): PracticeSession {
  return { id: `${date}-${duration}`, date, duration };
}

function makeAttempt(date: string): PhraseAttempt {
  return { id: `attempt-${date}`, phraseId: "p1", date, bpm: 80, result: "ok" };
}

/** 今日を含めて当週（月曜起点）に収まる経過日数の上限 */
function daysSinceMonday(): number {
  return (NOW.getDay() + 6) % 7;
}

describe("calcStats", () => {
  it("空配列のときは初期値を返す", () => {
    const stats = calcStats([], [], NOW);
    expect(stats.totalDuration).toBe(0);
    expect(stats.totalSessions).toBe(0);
    expect(stats.weeklyDuration).toBe(0);
    expect(stats.weeklyPracticeDays).toBe(0);
    expect(stats.streakDays).toBe(0);
    expect(stats.weeklyData).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(stats.weeklyPracticedDays).toEqual([false, false, false, false, false, false, false]);
  });

  it("累計時間と総回数を集計する", () => {
    const stats = calcStats(
      [makeSession(daysAgoIso(1), 600), makeSession(daysAgoIso(40), 1200)],
      [],
      NOW,
    );
    expect(stats.totalDuration).toBe(1800);
    expect(stats.totalSessions).toBe(2);
  });

  it("当日と前日にセッションがあれば streakDays が 2 になる", () => {
    const stats = calcStats(
      [makeSession(daysAgoIso(0), 60), makeSession(daysAgoIso(1), 60)],
      [],
      NOW,
    );
    expect(stats.streakDays).toBe(2);
  });

  it("今日まだ練習していなくても、昨日までの連続日数を返す", () => {
    const sessions = [makeSession(daysAgoIso(1), 60), makeSession(daysAgoIso(2), 60)];
    expect(calcStats(sessions, [], NOW).streakDays).toBe(2);
  });

  it("最後の練習が一昨日以前なら streakDays は 0", () => {
    const stats = calcStats(
      [makeSession(daysAgoIso(2), 60), makeSession(daysAgoIso(3), 60)],
      [],
      NOW,
    );
    expect(stats.streakDays).toBe(0);
  });

  it("結果記録だけの日も今週の練習日数と連続日数に数える", () => {
    const stats = calcStats([], [makeAttempt(daysAgoIso(0))], NOW);
    expect(stats.weeklyPracticeDays).toBe(1);
    expect(stats.streakDays).toBe(1);
  });

  it("前日のセッションと当日の結果記録で連続日数が繋がる", () => {
    const stats = calcStats(
      [makeSession(daysAgoIso(1), 60)],
      [makeAttempt(daysAgoIso(0))],
      NOW,
    );
    expect(stats.streakDays).toBe(2);
  });

  it("同じ日のセッションと結果記録は1日として数える", () => {
    const stats = calcStats(
      [makeSession(daysAgoIso(0, 9), 60)],
      [makeAttempt(daysAgoIso(0, 21)), makeAttempt(daysAgoIso(0, 22))],
      NOW,
    );
    expect(stats.weeklyPracticeDays).toBe(1);
  });

  it("当週内の異なる日を数える", () => {
    const days = Array.from({ length: daysSinceMonday() + 1 }, (_, i) => i);
    const stats = calcStats([], days.map((n) => makeAttempt(daysAgoIso(n))), NOW);
    expect(stats.weeklyPracticeDays).toBe(days.length);
  });

  it("先週以前の練習は今週の練習日数に入らない", () => {
    const lastWeek = daysSinceMonday() + 1;
    const stats = calcStats(
      [makeSession(daysAgoIso(lastWeek), 60)],
      [makeAttempt(daysAgoIso(lastWeek + 1))],
      NOW,
    );
    expect(stats.weeklyPracticeDays).toBe(0);
  });

  it("結果記録だけの日もバーに立つ", () => {
    const todayIdx = daysSinceMonday();
    const stats = calcStats([], [makeAttempt(daysAgoIso(0))], NOW);
    expect(stats.weeklyPracticedDays[todayIdx]).toBe(true);
    expect(stats.weeklyPracticedDays.filter(Boolean)).toHaveLength(1);
  });

  it("結果記録は時間と回数の集計に影響しない", () => {
    const stats = calcStats(
      [makeSession(daysAgoIso(0), 300)],
      [makeAttempt(daysAgoIso(0)), makeAttempt(daysAgoIso(1))],
      NOW,
    );
    expect(stats.totalDuration).toBe(300);
    expect(stats.totalSessions).toBe(1);
    expect(stats.weeklyDuration).toBe(300);
  });

  it("渡した now の練習日を今日として週と連続日数を決める", () => {
    const sundayEvening = new Date(2026, 9, 18, 21, 0).toISOString();
    const sessions = [makeSession(sundayEvening, 600)];

    const onSunday = calcStats(sessions, [], new Date(2026, 9, 18, 23, 0));
    expect(onSunday.weeklyPracticeDays).toBe(1);
    expect(onSunday.weeklyDuration).toBe(600);
    expect(onSunday.streakDays).toBe(1);

    const lateNight = calcStats(sessions, [], new Date(2026, 9, 19, 3, 59));
    expect(lateNight).toEqual(onSunday);

    const onMonday = calcStats(sessions, [], new Date(2026, 9, 19, 4, 0));
    expect(onMonday.weeklyPracticeDays).toBe(0);
    expect(onMonday.weeklyDuration).toBe(0);
    expect(onMonday.weeklyPracticedDays).toEqual([false, false, false, false, false, false, false]);
  });

  it("月曜の夜に始めて火曜0:20に付けた記録は、月曜の練習として数える", () => {
    const stats = calcStats(
      [makeSession(new Date(2026, 9, 20, 0, 20).toISOString(), 600)],
      [],
      new Date(2026, 9, 20, 23, 0),
    );
    expect(stats.weeklyPracticedDays).toEqual([true, false, false, false, false, false, false]);
    expect(stats.weeklyData[0]).toBe(600);
    expect(stats.streakDays).toBe(1);
  });

  it("基準日の曜日を月曜起点の番号で返す", () => {
    // 2026-11-23 は月曜、2026-11-29 は日曜
    expect(calcStats([], [], new Date(2026, 10, 23, 12)).todayWeekIndex).toBe(0);
    expect(calcStats([], [], new Date(2026, 10, 27, 12)).todayWeekIndex).toBe(4);
    expect(calcStats([], [], new Date(2026, 10, 29, 12)).todayWeekIndex).toBe(6);
  });
});
