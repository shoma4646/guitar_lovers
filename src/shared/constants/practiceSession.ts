/**
 * 練習記録の練習時間の目安
 * タイマーからの記録と手動の記録で同じ値を使う
 */

/** これ以上の練習時間は誤りを疑い、記録前に確認する */
export const LONG_SESSION_SECONDS = 3 * 60 * 60;

/** 1件の練習記録に入れられる最大の練習時間（1日分） */
export const MAX_SESSION_SECONDS = 24 * 60 * 60;
