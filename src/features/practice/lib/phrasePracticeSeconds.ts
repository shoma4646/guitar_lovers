import { LONG_SESSION_SECONDS } from "@/shared/constants/practiceSession";

/**
 * フレーズを始めてからの練習時間（秒）を返す
 * 3時間以上なら、アプリを閉じて休んでいた時間が混ざっているとみなしてnullを返す
 * @param startedAt - フレーズを始めた時刻（エポックミリ秒）
 * @param now - 現在時刻（エポックミリ秒）
 */
export function phrasePracticeSeconds(startedAt: number, now: number): number | null {
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  return seconds >= LONG_SESSION_SECONDS ? null : seconds;
}
