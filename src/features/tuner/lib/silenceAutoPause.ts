/** 音を拾えない状態がこの時間続いたら、マイク入力を自動で一時停止する */
export const SILENCE_AUTO_PAUSE_MS = 3 * 60 * 1000;

/**
 * 最後に音を拾った時刻から、無音による自動一時停止の時間が経ったかを返す
 * @param lastSignalAtMs - 最後に音を拾った（または入力を開始した）時刻
 * @param nowMs - 現在時刻
 */
export function shouldAutoPause(lastSignalAtMs: number, nowMs: number): boolean {
  return nowMs - lastSignalAtMs >= SILENCE_AUTO_PAUSE_MS;
}
