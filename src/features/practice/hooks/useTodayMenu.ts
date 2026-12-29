import { useMemo } from "react";
import { usePracticePhrases } from "@/features/practice/api/usePracticePhrases";
import { usePhraseAttempts } from "@/features/practice/api/usePhraseAttempts";
import { buildTodayMenu, type TodayMenuEntry } from "@/features/practice/lib/progression";
import { usePracticeDay } from "@/shared/hooks/usePracticeDay";
import { practiceDayToDate, type PracticeDay } from "@/shared/lib/practiceDay";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";

const NO_ENTRIES: TodayMenuEntry[] = [];

type LastBuilt = {
  phrases: readonly PracticePhrase[];
  attempts: readonly PhraseAttempt[];
  practiceDay: PracticeDay;
  menu: TodayMenuEntry[];
};

let lastBuilt: LastBuilt | null = null;

/** 入力の参照と練習日が前回と同じなら前回のメニューを返し、部品をまたいで組み立てを1回にする */
function buildSharedTodayMenu(
  phrases: PracticePhrase[],
  attempts: PhraseAttempt[],
  practiceDay: PracticeDay,
): TodayMenuEntry[] {
  if (
    lastBuilt !== null &&
    lastBuilt.phrases === phrases &&
    lastBuilt.attempts === attempts &&
    lastBuilt.practiceDay === practiceDay
  ) {
    return lastBuilt.menu;
  }
  const menu = buildTodayMenu(phrases, attempts, practiceDayToDate(practiceDay));
  lastBuilt = { phrases, attempts, practiceDay, menu };
  return menu;
}

/** 部品をまたいで共有している今日のメニューを捨てる（テストで前のテストの結果を拾わないようにする） */
export function clearSharedTodayMenu(): void {
  lastBuilt = null;
}

/**
 * 保存済みフレーズと練習結果から組んだ今日の練習メニューを返す
 * フレーズ・練習結果・今日の練習日のどれかが変わったときだけ組み直す。
 * フレーズか練習結果の読み込み前・失敗時と、enabled が false の間は組み立てずに空を返す
 */
export function useTodayMenu({ enabled = true }: { enabled?: boolean } = {}): TodayMenuEntry[] {
  const { data: phrases } = usePracticePhrases();
  const { data: attempts } = usePhraseAttempts();
  const practiceDay = usePracticeDay();
  return useMemo(
    () =>
      enabled && phrases !== undefined && attempts !== undefined
        ? buildSharedTodayMenu(phrases, attempts, practiceDay)
        : NO_ENTRIES,
    [enabled, phrases, attempts, practiceDay],
  );
}
