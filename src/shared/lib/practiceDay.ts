/**
 * 端末ローカルの「練習日」を表す "YYYY-MM-DD" 文字列
 * 深夜まで弾いた練習をその夜の日に数えるため、朝4時までは前の日として扱う
 */
export type PracticeDay = string;

/** 練習日が切り替わる時刻（時）。これより前は前日の夜の練習とみなす */
export const PRACTICE_DAY_START_HOUR = 4;

/** 日時を練習日 "YYYY-MM-DD" に変換する */
export function toPracticeDay(date: Date): PracticeDay {
  const day = practiceDateOf(date);
  const y = day.getFullYear();
  const m = String(day.getMonth() + 1).padStart(2, "0");
  const d = String(day.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** 日時が入る練習日の、端末ローカル正午の Date を返す（日・曜日の計算の基準用） */
export function practiceDateOf(date: Date): Date {
  const offset = date.getHours() < PRACTICE_DAY_START_HOUR ? -1 : 0;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset, 12, 0, 0, 0);
}

/** 練習日 "YYYY-MM-DD" を、その日の端末ローカル正午の Date に戻す（日だけを使う計算の基準日時用） */
export function practiceDayToDate(day: PracticeDay): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

/** 2つの日時が同じ練習日か */
export function isSamePracticeDay(a: Date, b: Date): boolean {
  return toPracticeDay(a) === toPracticeDay(b);
}

/** `now` から次に練習日が切り替わる端末ローカル 4:00 までのミリ秒 */
export function msUntilNextPracticeDay(now: Date): number {
  const day = practiceDateOf(now);
  const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, PRACTICE_DAY_START_HOUR);
  return next.getTime() - now.getTime();
}

const MS_PER_CALENDAR_DAY = 24 * 60 * 60 * 1000;

/** `from` から `to` までの練習日の差（日数）を返す。夏時間で1日が23・25時間でも1日として数える */
export function diffPracticeDays(from: Date, to: Date): number {
  const [a, b] = [practiceDateOf(from), practiceDateOf(to)];
  const fromUtc = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const toUtc = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((toUtc - fromUtc) / MS_PER_CALENDAR_DAY);
}
