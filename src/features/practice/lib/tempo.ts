import { clampBpm } from "@/shared/constants/bpm";

/**
 * メトロノームBPMをdelta刻みで変更する
 * @param value - 現在のBPM
 * @param delta - 増減幅（通常は±1。長押し加速でも同じ関数を呼び続ける想定）
 */
export function stepBpm(value: number, delta: number): number {
  return clampBpm(value + delta);
}

/** テンポを出すのに必要な、叩いた回数 */
export const MIN_TAPS = 4;
/** これより長く空いたら、最初から数え直す */
const TAP_RESET_MS = 2000;
/** テンポを出すのに使う、直近に叩いた回数。多いほど安定し、少ないほど叩き直しに早く追従する */
const MAX_TAPS = 8;

/**
 * 叩いた時刻の一覧に、新しい時刻を足す。前回から2秒を超えて空いていたら数え直す
 * @param taps - これまでに叩いた時刻（ミリ秒、古い順）
 * @param now - 今叩いた時刻（ミリ秒）
 */
export function addTap(taps: readonly number[], now: number): number[] {
  const last = taps.at(-1);
  if (last === undefined || now - last > TAP_RESET_MS) return [now];
  return [...taps, now].slice(-MAX_TAPS);
}

/**
 * 叩いた時刻の間隔の中央値から、テンポ（BPM。丸めない）を出す。4回叩くまではnull
 * 平均ではなく中央値を使い、1回だけ叩き損ねても値が動かないようにする
 * @param taps - 叩いた時刻（ミリ秒、古い順）
 */
export function tempoFromTaps(taps: readonly number[]): number | null {
  if (taps.length < MIN_TAPS) return null;
  const intervals = taps.slice(1).map((time, index) => time - taps[index]).sort((a, b) => a - b);
  const middle = Math.floor(intervals.length / 2);
  const median = intervals.length % 2 === 1 ? intervals[middle] : (intervals[middle - 1] + intervals[middle]) / 2;
  return median > 0 ? 60_000 / median : null;
}
