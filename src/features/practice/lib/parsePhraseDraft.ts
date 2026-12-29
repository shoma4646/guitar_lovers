import { BPM_MAX, BPM_MIN, clampBpm, isValidBpm } from "@/shared/constants/bpm";
import type { BeatsPerBar } from "@/shared/constants/meter";
import { parseIntegerInput } from "@/shared/lib/parseIntegerInput";

/** フレーズ保存シートが確定させる入力値 */
export type SavePhraseInput = {
  name: string;
  currentBpm: number;
  targetBpm: number;
};

/** フレーズ保存シートから保存を頼む内容 */
export type SavePhraseRequest = SavePhraseInput & { beatsPerBar: BeatsPerBar };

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

export const BPM_INPUT_ERRORS = {
  decimal: "小数は入力できません。整数で入力してください",
  unit: "数字だけを入力してください（「BPM」などの単位は不要です）",
} as const;

/** メトロノームBPMから、名前を入れればそのまま保存できるシートの初期値を作る */
export function defaultPhraseDraft(metronomeBpm: number): PhraseDraft {
  const currentBpm = Math.min(clampBpm(metronomeBpm), PHRASE_CURRENT_BPM_MAX);
  const targetBpm = clampBpm(currentBpm + DEFAULT_TARGET_BPM_STEP);
  return { name: "", currentBpm: String(currentBpm), targetBpm: String(targetBpm) };
}

type ParseFieldResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** フレーズ名の入力を検証し、前後の空白を除いた名前を返す */
export function parsePhraseName(text: string): ParseFieldResult<string> {
  const name = text.trim();
  return name ? { ok: true, value: name } : { ok: false, error: "フレーズの名前を入力してください" };
}

/** 目標BPMの入力が許容範囲の整数かを検証する。到達BPMとの大小は見ない */
export function parseTargetBpm(text: string): ParseFieldResult<number> {
  const target = parseIntegerInput(text);
  if (!target.ok && target.reason !== "empty") {
    return { ok: false, error: BPM_INPUT_ERRORS[target.reason] };
  }
  if (!target.ok || !isValidBpm(target.value)) {
    return { ok: false, error: `目標BPMは${BPM_MIN}〜${BPM_MAX}の範囲で入力してください` };
  }
  return { ok: true, value: target.value };
}

/** 入力値を検証し、保存できる値か、誤りのある欄と利用者向けのエラーメッセージを返す */
export function parsePhraseDraft(draft: PhraseDraft): ParsePhraseDraftResult {
  const name = parsePhraseName(draft.name);
  if (!name.ok) return { ok: false, field: "name", error: name.error };
  const current = parseIntegerInput(draft.currentBpm);
  if (!current.ok && current.reason !== "empty") {
    return { ok: false, field: "currentBpm", error: BPM_INPUT_ERRORS[current.reason] };
  }
  if (!current.ok || !isValidBpm(current.value) || current.value > PHRASE_CURRENT_BPM_MAX) {
    return {
      ok: false,
      field: "currentBpm",
      error: `現在のBPMは${BPM_MIN}〜${PHRASE_CURRENT_BPM_MAX}の範囲で入力してください`,
    };
  }
  const target = parseTargetBpm(draft.targetBpm);
  if (!target.ok) return { ok: false, field: "targetBpm", error: target.error };
  const currentBpm = current.value;
  const targetBpm = target.value;
  if (targetBpm <= currentBpm) {
    return { ok: false, field: "targetBpm", error: "目標BPMは現在のBPMより大きい値にしてください" };
  }
  return { ok: true, value: { name: name.value, currentBpm, targetBpm } };
}
