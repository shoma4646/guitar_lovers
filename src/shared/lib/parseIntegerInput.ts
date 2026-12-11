/** 整数入力欄の検査結果。ok でないときは原因（未入力・小数・単位付き）を返す */
export type IntegerInputResult =
  | { ok: true; value: number }
  | { ok: false; reason: "empty" | "decimal" | "unit" };

/** 全角数字と全角の小数点・カンマを半角にし、前後の空白を除く */
export function normalizeIntegerInput(input: string): string {
  return input.replace(/[０-９．，]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).trim();
}

/**
 * テキスト入力を整数として読む。全角数字は半角として扱い、
 * 数字だけの形のときにだけ数値化する（範囲の検査は呼び出し側が行う）
 */
export function parseIntegerInput(input: string): IntegerInputResult {
  const text = normalizeIntegerInput(input);
  if (/^\d+$/.test(text)) return { ok: true, value: Number(text) };
  if (/^\d*[.,]\d*$/.test(text) && /\d/.test(text)) return { ok: false, reason: "decimal" };
  if (/^\d+([.,]\d+)?\s*\D/.test(text)) return { ok: false, reason: "unit" };
  return { ok: false, reason: "empty" };
}
