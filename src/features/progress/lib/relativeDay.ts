import { diffPracticeDays } from "@/shared/lib/practiceDay";
import { formatDateShort } from "@/features/progress/lib/formatters";

/** 記録日時を `now` と練習日で比べ、「今日」「昨日」または "M/D" を返す */
export function formatRelativeDay(iso: string, now: Date): string {
  const days = diffPracticeDays(new Date(iso), now);
  if (days === 0) return "今日";
  if (days === 1) return "昨日";
  return formatDateShort(iso);
}
