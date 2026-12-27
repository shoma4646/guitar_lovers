/**
 * チューナーの✓（弦ごとのチューニング完了）を付け外しする判定
 *
 * ✓は「今合っている」を表すため、同じ弦で同じ判定（合う／ずれる）が途切れずに続いたときだけ反転する。
 */

import { TUNING_THRESHOLD_CENTS } from "@/shared/constants/tuning";

/** 許容範囲内がこの時間続いたら弦をチューニング済みにする */
export const TUNED_HOLD_MS = 500;

/** チューニング済みの弦で許容範囲外がこの時間続いたら✓を外す。音程の一瞬の揺れでは外さない */
export const DETUNED_HOLD_MS = 1000;

/** 検出音に最も近い弦と、その弦からのセント差 */
export type NearestString = { index: number; cents: number };

/** 同じ弦で同じ判定が続いている区間。since はその判定が始まった時刻 */
export type TuneHold = { stringIndex: number; inTune: boolean; since: number };

/**
 * 新しい検出結果を受けて、同じ判定が続いている区間を返す
 * 弦か判定が変わったときは now から数え直し、無音（null）では区間を切る
 */
export function nextTuneHold(
  previous: TuneHold | null,
  nearest: NearestString | null,
  now: number,
): TuneHold | null {
  if (nearest === null) return null;
  const stringIndex = nearest.index;
  const inTune = Math.abs(nearest.cents) <= TUNING_THRESHOLD_CENTS;
  return previous !== null && previous.stringIndex === stringIndex && previous.inTune === inTune
    ? previous
    : { stringIndex, inTune, since: now };
}

/**
 * 続いている判定でその弦の✓を反転させるまでの残り時間（ミリ秒）を返す
 * 既に判定どおりの状態なら null。0以下なら今すぐ反転する
 */
export function msUntilTunedFlip(
  tunedStrings: readonly boolean[],
  hold: TuneHold,
  now: number,
): number | null {
  if (tunedStrings[hold.stringIndex] === hold.inTune) return null;
  return (hold.inTune ? TUNED_HOLD_MS : DETUNED_HOLD_MS) - (now - hold.since);
}
