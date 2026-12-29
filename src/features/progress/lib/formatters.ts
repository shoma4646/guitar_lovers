import { practiceDateOf } from "@/shared/lib/practiceDay";

/** 秒数を "h時間m分" 形式にフォーマットする */
export function formatDurationLong(seconds: number): string {
  if (seconds < 60) return `${seconds}秒`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m}分`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h}時間` : `${h}時間${rem}分`;
}

/** 記録日時が入る練習日を "M/D" 形式にする */
export function formatDateShort(isoDate: string): string {
  const d = practiceDateOf(new Date(isoDate));
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
