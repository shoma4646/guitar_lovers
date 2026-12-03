import { useMemo } from "react";
import { usePracticePhrases } from "@/features/practice/api/usePracticePhrases";
import { usePhraseAttempts } from "@/features/practice/api/usePhraseAttempts";
import { buildTodayMenu, type TodayMenuEntry } from "@/features/practice/lib/progression";
import { useLocalDay } from "@/shared/hooks/useLocalDay";
import { localDayToDate, type LocalDay } from "@/shared/lib/localDay";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";

const NO_ATTEMPTS: PhraseAttempt[] = [];
const NO_ENTRIES: TodayMenuEntry[] = [];

type LastBuilt = {
  phrases: readonly PracticePhrase[];
  attempts: readonly PhraseAttempt[];
  localDay: LocalDay;
  menu: TodayMenuEntry[];
};

let lastBuilt: LastBuilt | null = null;

/** 入力の参照と暦日が前回と同じなら前回のメニューを返し、部品をまたいで組み立てを1回にする */
function buildSharedTodayMenu(
  phrases: PracticePhrase[],
  attempts: PhraseAttempt[],
  localDay: LocalDay,
): TodayMenuEntry[] {
  if (
    lastBuilt !== null &&
    lastBuilt.phrases === phrases &&
    lastBuilt.attempts === attempts &&
    lastBuilt.localDay === localDay
  ) {
    return lastBuilt.menu;
  }
  const menu = buildTodayMenu(phrases, attempts, localDayToDate(localDay));
  lastBuilt = { phrases, attempts, localDay, menu };
  return menu;
}

/** 部品をまたいで共有している今日のメニューを捨てる（テストで前のテストの結果を拾わないようにする） */
export function clearSharedTodayMenu(): void {
  lastBuilt = null;
}

/**
 * 保存済みフレーズと練習結果から組んだ今日の練習メニューを返す
 * フレーズ・練習結果・端末ローカルの今日の暦日のどれかが変わったときだけ組み直す（練習結果の読み込み前・失敗時は記録なしとして扱う）。
 * フレーズの読み込み前・失敗時と、enabled が false の間は組み立てずに空を返す
 */
export function useTodayMenu({ enabled = true }: { enabled?: boolean } = {}): TodayMenuEntry[] {
  const { data: phrases } = usePracticePhrases();
  const { data: attempts } = usePhraseAttempts();
  const localDay = useLocalDay();
  return useMemo(
    () =>
      enabled && phrases !== undefined
        ? buildSharedTodayMenu(phrases, attempts ?? NO_ATTEMPTS, localDay)
        : NO_ENTRIES,
    [enabled, phrases, attempts, localDay],
  );
}
