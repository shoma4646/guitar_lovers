import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";

/**
 * 保存時のBPMと残っている練習結果だけから、到達BPM・更新日時・卒業日時を求め直したフレーズを返す
 *
 * 更新日時は、到達BPMが今の値になった記録の日時（無ければ保存した日時）に戻す。
 * 到達BPMが変わらないとき、および保存時のBPM（initialBpm）が無く求め直せないときは、渡したフレーズをそのまま返す
 * @param phrase - 対象フレーズ
 * @param remainingAttempts - 対象フレーズに残っている練習結果（順不同で可）
 */
export function rebuildReachedState(
  phrase: PracticePhrase,
  remainingAttempts: PhraseAttempt[],
): PracticePhrase {
  if (phrase.initialBpm === undefined) return phrase;

  let currentBpm = phrase.initialBpm;
  let updatedAt = phrase.createdAt;
  const okAttempts = remainingAttempts
    .filter((attempt) => attempt.result === "ok")
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  for (const attempt of okAttempts) {
    if (attempt.bpm <= currentBpm) continue;
    currentBpm = attempt.bpm;
    updatedAt = attempt.date;
  }

  if (currentBpm === phrase.currentBpm) return phrase;
  const { graduatedAt, ...rest } = phrase;
  const keepsGraduation = graduatedAt !== undefined && currentBpm >= phrase.targetBpm;
  return { ...rest, currentBpm, updatedAt, ...(keepsGraduation ? { graduatedAt } : {}) };
}
