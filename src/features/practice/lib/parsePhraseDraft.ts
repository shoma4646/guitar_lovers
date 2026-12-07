import { BPM_MAX, BPM_MIN, clampBpm, isValidBpm } from "@/shared/constants/bpm";

/** フレーズ保存シートが確定させる入力値 */
export type SavePhraseInput = {
  name: string;
  currentBpm: number;
  targetBpm: number;
};

/** フレーズ保存シートの未検証の入力値（テキスト入力そのまま） */
export type PhraseDraft = {
  name: string;
  currentBpm: string;
  targetBpm: string;
};

/** フレーズ保存シートの入力欄 */
export type PhraseDraftField = keyof PhraseDraft;

export type ParsePhraseDraftResult =
  | { ok: true; value: SavePhraseInput }
  | { ok: false; field: PhraseDraftField; error: string };

/** 目標は現在より大きくなければならないため、現在BPMに登録できる上限は全体の上限より1小さい */
export const PHRASE_CURRENT_BPM_MAX = BPM_MAX - 1;

const DEFAULT_TARGET_BPM_STEP = 20;

/** メトロノームBPMから、名前を入れればそのまま保存できるシートの初期値を作る */
export function defaultPhraseDraft(metronomeBpm: number): PhraseDraft {
  const currentBpm = Math.min(clampBpm(metronomeBpm), PHRASE_CURRENT_BPM_MAX);
  const targetBpm = clampBpm(currentBpm + DEFAULT_TARGET_BPM_STEP);
  return { name: "", currentBpm: String(currentBpm), targetBpm: String(targetBpm) };
}

/** 入力値を検証し、保存できる値か、誤りのある欄と利用者向けのエラーメッセージを返す */
export function parsePhraseDraft(draft: PhraseDraft): ParsePhraseDraftResult {
  const name = draft.name.trim();
  if (!name) {
    return { ok: false, field: "name", error: "フレーズの名前を入力してください" };
  }
  const currentBpm = parseInt(draft.currentBpm, 10);
  const targetBpm = parseInt(draft.targetBpm, 10);
  if (!isValidBpm(currentBpm) || currentBpm > PHRASE_CURRENT_BPM_MAX) {
    return {
      ok: false,
      field: "currentBpm",
      error: `現在のBPMは${BPM_MIN}〜${PHRASE_CURRENT_BPM_MAX}の範囲で入力してください`,
    };
  }
  if (!isValidBpm(targetBpm)) {
    return { ok: false, field: "targetBpm", error: `目標BPMは${BPM_MIN}〜${BPM_MAX}の範囲で入力してください` };
  }
  if (targetBpm <= currentBpm) {
    return { ok: false, field: "targetBpm", error: "目標BPMは現在のBPMより大きい値にしてください" };
  }
  return { ok: true, value: { name, currentBpm, targetBpm } };
}
