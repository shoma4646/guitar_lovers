import { practiceDayToDate, toPracticeDay, type PracticeDay } from "@/shared/lib/practiceDay";

/** 手動記録で選べる日付。つけ忘れの後付けに足りる2日前までに限る */
export const MANUAL_SESSION_DAYS = [
  { daysAgo: 0, label: "今日" },
  { daysAgo: 1, label: "昨日" },
  { daysAgo: 2, label: "2日前" },
] as const;

export type ManualSessionDaysAgo = (typeof MANUAL_SESSION_DAYS)[number]["daysAgo"];

/**
 * 手動記録の練習日時を決める
 * 今日なら保存する時点の日時、過去の日なら時刻が分からないためその日の正午にする
 * @param baseDay - 「今日」とみなす練習日。入力中に日が変わったときは、入力を始めた日のままにする
 */
export function resolveManualSessionDate(
  baseDay: PracticeDay,
  daysAgo: ManualSessionDaysAgo,
  now: Date,
): { date: string; timeUnknown?: true } {
  if (daysAgo === 0 && toPracticeDay(now) === baseDay) return { date: now.toISOString() };
  const day = practiceDayToDate(baseDay);
  day.setDate(day.getDate() - daysAgo);
  return { date: day.toISOString(), timeUnknown: true };
}
