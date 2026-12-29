import { BPM_MAX, clampBpm } from "@/shared/constants/bpm";
import type { PracticePhrase } from "@/shared/types/models";
import { parsePhraseName, parseTargetBpm, type PhraseDraft } from "./parsePhraseDraft";
import { isGraduated } from "./progression";

const RAISE_TARGET_STEP = 10;

/** フレーズ編集シートを開く依頼 */
export type PhraseEditRequest = {
  phrase: PracticePhrase;
  /** trueなら「目標を上げる」として、引き上げた目標BPMを入力欄に入れて開く */
  raisesTarget: boolean;
};

/** フレーズ編集シートの未検証の入力値（テキスト入力そのまま） */
export type PhraseEditDraft = Pick<PhraseDraft, "name" | "targetBpm">;

/** 保存する変更。変えていない項目は含まない */
export type PhraseEditPatch = Partial<Pick<PracticePhrase, "name" | "targetBpm" | "beatsPerBar">>;

export type ParsePhraseEditResult =
  | { ok: true; patch: PhraseEditPatch }
  | { ok: false; field: keyof PhraseEditDraft; error: string };

/**
 * 卒業済みで、まだ目標を引き上げる余地があるかを返す
 * @param reachedBpm - 記録を加味した到達BPM
 * @param targetBpm - 今の目標BPM
 */
export function canRaiseTarget(reachedBpm: number, targetBpm: number): boolean {
  return isGraduated(reachedBpm, targetBpm) && reachedBpm < BPM_MAX;
}

/** 引き上げ先の目標BPM。今の目標+10で、到達BPMが目標を超えていれば未卒業に戻るよう到達BPM+10にする */
export function raisedTargetBpm(targetBpm: number, reachedBpm: number): number {
  return clampBpm(Math.max(targetBpm, reachedBpm) + RAISE_TARGET_STEP);
}

/** 編集シートの初期値を作る */
export function initialPhraseEditDraft(
  { phrase, raisesTarget }: PhraseEditRequest,
  reachedBpm: number,
): PhraseEditDraft {
  const targetBpm = raisesTarget
    ? raisedTargetBpm(phrase.targetBpm, reachedBpm)
    : phrase.targetBpm;
  return { name: phrase.name, targetBpm: String(targetBpm) };
}

/**
 * 編集シートの入力値を検証し、変わった項目だけの差分か、誤りのある欄とエラーメッセージを返す
 * 目標BPMを変えるときは到達BPMより大きい値だけを受け付ける（変えなければ卒業済みでも名前だけ直せる）
 */
export function parsePhraseEditDraft(
  draft: PhraseEditDraft,
  phrase: Pick<PracticePhrase, "name" | "targetBpm">,
  reachedBpm: number,
): ParsePhraseEditResult {
  const name = parsePhraseName(draft.name);
  if (!name.ok) return { ok: false, field: "name", error: name.error };
  const target = parseTargetBpm(draft.targetBpm);
  if (!target.ok) return { ok: false, field: "targetBpm", error: target.error };

  const changesTarget = target.value !== phrase.targetBpm;
  if (changesTarget && target.value <= reachedBpm) {
    return {
      ok: false,
      field: "targetBpm",
      error: `目標BPMは到達BPM（${reachedBpm}）より大きい値にしてください`,
    };
  }
  return {
    ok: true,
    patch: {
      ...(name.value !== phrase.name ? { name: name.value } : {}),
      ...(changesTarget ? { targetBpm: target.value } : {}),
    },
  };
}
