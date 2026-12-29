import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import {
  resolveBaseline,
  resolveCurrentBpm,
  resolveGraduatedAt,
} from "@/features/practice/lib/progression";

/** フレーズ1件分のBPM推移サマリ */
export interface PhraseProgressSummary {
  phrase: PracticePhrase;
  /** 保存時のBPM。基準を置き直していれば、そのときのBPM */
  startBpm: number;
  /** 現在の到達BPM */
  currentBpm: number;
  /** 目標BPM */
  targetBpm: number;
  /** 開始BPMから目標BPMまでの達成率（0〜1に正規化） */
  progressRatio: number;
  /** 開始BPMから現在BPMまでの上昇幅 */
  gainBpm: number;
  /** 卒業日時。未卒業ならundefined */
  graduatedAt: string | undefined;
  /** 今の到達BPMで初めて弾けた日時。開始BPMのままなら、保存した日時か基準を置き直した日時 */
  reachedAt: string;
}

/**
 * フレーズと関連する練習結果からBPM推移サマリを計算する
 * @param phrase - 対象フレーズ
 * @param attempts - 対象フレーズの練習結果一覧（順不同で可）
 */
export function summarizePhraseProgress(
  phrase: PracticePhrase,
  attempts: PhraseAttempt[],
): PhraseProgressSummary {
  const startBpm = resolveBaseline(phrase, attempts).bpm;
  const currentBpm = resolveCurrentBpm(phrase, attempts);
  const targetBpm = phrase.targetBpm;
  const span = targetBpm - startBpm;
  const progressRatio =
    span <= 0
      ? currentBpm >= targetBpm
        ? 1
        : 0
      : clamp((currentBpm - startBpm) / span, 0, 1);

  return {
    phrase,
    startBpm,
    currentBpm,
    targetBpm,
    progressRatio,
    gainBpm: currentBpm - startBpm,
    graduatedAt: resolveGraduatedAt(phrase, attempts),
    reachedAt: resolveReachedAt(phrase, attempts, currentBpm),
  };
}

function resolveReachedAt(
  phrase: PracticePhrase,
  attempts: PhraseAttempt[],
  currentBpm: number,
): string {
  const baseline = resolveBaseline(phrase, attempts);
  if (currentBpm === baseline.bpm) return baseline.rebasedAt ?? phrase.updatedAt;
  const firstReached = baseline.attempts
    .filter((a) => a.result === "ok" && a.bpm === currentBpm)
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))[0];
  return firstReached?.date ?? phrase.updatedAt;
}

/** 卒業済みフレーズのサマリ（graduatedAtが確定している） */
export type GraduatedPhraseSummary = PhraseProgressSummary & { graduatedAt: string };

/** 進捗タブに出すフレーズの振り分け結果 */
export interface PhraseProgressSplit {
  /** 練習中フレーズ（今の到達BPMになった日時の新しい順） */
  inProgress: PhraseProgressSummary[];
  /** 卒業したフレーズ（卒業日の新しい順） */
  graduated: GraduatedPhraseSummary[];
}

/**
 * フレーズのサマリを、練習中と卒業に振り分けて並べる
 *
 * アーカイブ済みは練習中からだけ除く。卒業は積み上げた成果のため、片付けても残す
 * @param phrases - 全フレーズ
 * @param attempts - 全フレーズの練習結果（フレーズごとに絞り込んでから集計する）
 */
export function splitPhraseProgress(
  phrases: PracticePhrase[],
  attempts: PhraseAttempt[],
): PhraseProgressSplit {
  const summaries = phrases.map((phrase) =>
    summarizePhraseProgress(
      phrase,
      attempts.filter((a) => a.phraseId === phrase.id),
    ),
  );

  const inProgress = summaries
    .filter((summary) => !summary.graduatedAt && !summary.phrase.archivedAt)
    .sort((a, b) => Date.parse(b.reachedAt) - Date.parse(a.reachedAt));

  const graduated = summaries
    .flatMap((summary) =>
      summary.graduatedAt ? [{ ...summary, graduatedAt: summary.graduatedAt }] : [],
    )
    .sort((a, b) => new Date(b.graduatedAt).getTime() - new Date(a.graduatedAt).getTime());

  return { inProgress, graduated };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
