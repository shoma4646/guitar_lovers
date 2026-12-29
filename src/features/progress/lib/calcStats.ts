import type {
  PhraseAttempt,
  PracticeSession,
  PracticeStats,
} from "@/shared/types/models";
import { diffPracticeDays, practiceDateOf, toPracticeDay } from "@/shared/lib/practiceDay";

/**
 * セッションとフレーズ練習結果から週次集計・練習日数・累計を計算する純粋関数。
 * `now` の練習日を今日として、月曜起点で当週を集計する。練習日（今週の練習日数・連続日数・weeklyPracticedDays）は
 * セッションと結果記録のどちらかがあった日を数え、時間と回数はセッションのみから集計する。
 * 連続日数は、今日まだ練習していなければ昨日までを数える（今日が終わるまでは途切れていないため）。
 */
export function calcStats(
  sessions: PracticeSession[],
  attempts: PhraseAttempt[],
  now: Date,
): PracticeStats {
  const today = practiceDateOf(now);
  const todayWeekIndex = (today.getDay() + 6) % 7;
  const monday = new Date(today);
  monday.setDate(today.getDate() - todayWeekIndex);

  const weeklyData = Array(7).fill(0) as number[];
  let weeklyDuration = 0;

  sessions.forEach((s) => {
    const date = new Date(s.date);
    const diffDays = diffPracticeDays(monday, date);
    if (diffDays >= 0 && diffDays < 7) {
      weeklyData[diffDays] += s.duration;
      weeklyDuration += s.duration;
    }
  });

  const practiceDates = [...sessions, ...attempts].map((item) => new Date(item.date));

  const weeklyPracticedDays = Array(7).fill(false) as boolean[];
  practiceDates.forEach((date) => {
    const diffDays = diffPracticeDays(monday, date);
    if (diffDays >= 0 && diffDays < 7) {
      weeklyPracticedDays[diffDays] = true;
    }
  });
  const weeklyPracticeDays = weeklyPracticedDays.filter(Boolean).length;

  const practicedDays = new Set(practiceDates.map(toPracticeDay));
  const checkDate = new Date(today);
  if (!practicedDays.has(toPracticeDay(checkDate))) checkDate.setDate(checkDate.getDate() - 1);
  let streakDays = 0;
  while (practicedDays.has(toPracticeDay(checkDate))) {
    streakDays++;
    checkDate.setDate(checkDate.getDate() - 1);
  }

  return {
    weeklyDuration,
    weeklyPracticeDays,
    streakDays,
    totalDuration: sessions.reduce((sum, s) => sum + s.duration, 0),
    totalSessions: sessions.length,
    weeklyData,
    weeklyPracticedDays,
    todayWeekIndex,
  };
}
