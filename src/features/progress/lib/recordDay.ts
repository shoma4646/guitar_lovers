import { practiceDateOf, practiceDayToDate, type PracticeDay } from "@/shared/lib/practiceDay";
import { formatDateShort } from "@/features/progress/lib/formatters";
import { formatRelativeDay } from "@/features/progress/lib/relativeDay";

/** 記録1件の日付の表記 */
export type RecordDay = {
  /** "M/D" */
  short: string;
  /** 「今日」「昨日」。それ以外の日はnull */
  named: string | null;
  /** 読み上げ用（例: "11月20日"、今日なら "11月20日（今日）"） */
  spoken: string;
};

/**
 * 記録の一覧に出す日付をまとめて作る
 * @param isoDate - 記録日時
 * @param today - 今日の練習日
 */
export function describeRecordDay(isoDate: string, today: PracticeDay): RecordDay {
  const short = formatDateShort(isoDate);
  const relative = formatRelativeDay(isoDate, practiceDayToDate(today));
  const named = relative === short ? null : relative;
  const date = practiceDateOf(new Date(isoDate));
  const spokenDate = `${date.getMonth() + 1}月${date.getDate()}日`;
  return { short, named, spoken: named ? `${spokenDate}（${named}）` : spokenDate };
}
