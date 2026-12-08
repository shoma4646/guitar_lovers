import { LONG_SESSION_SECONDS, MAX_SESSION_SECONDS } from "@/shared/constants/practiceSession";

export const LONG_SESSION_MINUTES = LONG_SESSION_SECONDS / 60;
export const MAX_SESSION_MINUTES = MAX_SESSION_SECONDS / 60;

export const MANUAL_MINUTES_ERRORS = {
  empty: "練習時間を入力してください（分単位）",
  decimal: "小数は入力できません。分単位の整数で入力してください",
  unit: "数字だけを入力してください（「分」などの単位は不要です）",
  tooLong: `1日（${MAX_SESSION_MINUTES}分）を超える練習時間は記録できません`,
} as const;

export type ManualMinutesResult =
  | { ok: true; minutes: number; needsConfirm: boolean }
  | { ok: false; error: string };

const toHalfWidth = (text: string) =>
  text.replace(/[０-９．，]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

/**
 * 手動記録の練習時間（分）の入力を検査する。
 * 全角数字は半角として扱い、整数の分だけを受け付ける。長時間は確認が要るかも返す
 */
export function parseManualMinutes(input: string): ManualMinutesResult {
  const text = toHalfWidth(input).trim();
  if (/^\d+$/.test(text)) {
    const minutes = Number(text);
    if (minutes <= 0) return { ok: false, error: MANUAL_MINUTES_ERRORS.empty };
    if (minutes > MAX_SESSION_MINUTES) return { ok: false, error: MANUAL_MINUTES_ERRORS.tooLong };
    return { ok: true, minutes, needsConfirm: minutes >= LONG_SESSION_MINUTES };
  }
  if (/^\d*[.,]\d*$/.test(text) && /\d/.test(text)) {
    return { ok: false, error: MANUAL_MINUTES_ERRORS.decimal };
  }
  if (/^\d+([.,]\d+)?\s*\D+$/.test(text)) {
    return { ok: false, error: MANUAL_MINUTES_ERRORS.unit };
  }
  return { ok: false, error: MANUAL_MINUTES_ERRORS.empty };
}
