import type { ABLoop, PracticePhrase } from "@/shared/types/models";

/**
 * A点とB点が両方設定され、B点がA点より後にあるか
 * ループの有効化・解除ボタンの活性判定と、フレーズ保存の可否判定の両方で使う
 * @param abLoop - 対象のABループ設定
 */
export function isValidLoopRange(abLoop: Pick<ABLoop, "pointA" | "pointB">): boolean {
  return abLoop.pointA !== null && abLoop.pointB !== null && abLoop.pointA < abLoop.pointB;
}

/** ABループのA点・B点が、フレーズや見本の区間の開始・終了位置と一致しているか */
export function isAtPhraseRange(
  abLoop: Pick<ABLoop, "pointA" | "pointB">,
  range: Pick<PracticePhrase, "startSec" | "endSec">,
): boolean {
  return abLoop.pointA === range.startSec && abLoop.pointB === range.endSec;
}

/** A点・B点を保存する時刻の刻み（秒） */
const POINT_STEP_SEC = 0.1;
/** 再生位置×10 の浮動小数誤差（0.3 * 10 = 3.0000000000000004 など）で1刻みずれないための許容幅 */
const STEP_EPSILON = 1e-9;

/**
 * ボタンを押した瞬間の再生位置から、A点・B点として保存する時刻を決める
 * 区間を狭めない向きに丸める（A点は0.1秒単位で切り捨て、B点は切り上げ）。B点は動画の長さを超えない（長さが分からなければ上限なし）
 * @param point - 設定する点
 * @param currentTime - 押した瞬間の再生位置（秒）
 * @param duration - 動画の総時間（秒）。分からなければnull
 */
export function resolvePointTime(point: "A" | "B", currentTime: number, duration: number | null): number {
  const steps = currentTime / POINT_STEP_SEC;
  if (point === "A") {
    const a = Math.floor(steps + STEP_EPSILON) * POINT_STEP_SEC;
    return a > currentTime ? currentTime : a;
  }
  const ceiled = Math.ceil(steps - STEP_EPSILON) * POINT_STEP_SEC;
  const b = ceiled < currentTime ? currentTime : ceiled;
  return duration === null ? b : Math.min(b, Math.max(duration, currentTime));
}

/**
 * A点またはB点をtimeに設定した新しいABループを返す
 * 設定後にA点がB点以上（区間が逆転・ゼロ幅）になる場合は、Alertで拒否せず反対側をnullにして
 * ループを無効化することで解決する（区間を壊さず、常にどちらかの点だけが残る状態にする）
 * 点がそろって初めて区間ができたときはループを有効にし、できている区間を動かしたときは有効・無効を保つ
 * @param abLoop - 現在のABループ設定
 * @param point - 設定する点
 * @param time - 設定する時刻（秒）
 */
export function applyPoint(abLoop: ABLoop, point: "A" | "B", time: number): ABLoop {
  if (point === "A") {
    const invalidatesB = abLoop.pointB !== null && time >= abLoop.pointB;
    return withLoopEnabled(abLoop, { pointA: time, pointB: invalidatesB ? null : abLoop.pointB });
  }
  const invalidatesA = abLoop.pointA !== null && time <= abLoop.pointA;
  return withLoopEnabled(abLoop, { pointA: invalidatesA ? null : abLoop.pointA, pointB: time });
}

/** 微調整ボタン1回で動かす秒数 */
export const NUDGE_SEC = POINT_STEP_SEC;

/**
 * A点・B点を前後にずらした新しいABループを返す。時刻は0.1秒単位にそろえる
 * 動かすと0秒より前・動画の長さより後・A点とB点の逆転になる場合や、区間ができていない場合はnull
 * @param abLoop - 現在のABループ設定
 * @param point - 動かす点
 * @param deltaSec - 動かす秒数（負なら前へ）
 * @param duration - 動画の総時間（秒）。分からなければnull
 */
export function nudgePoint(abLoop: ABLoop, point: "A" | "B", deltaSec: number, duration: number | null): ABLoop | null {
  const current = point === "A" ? abLoop.pointA : abLoop.pointB;
  if (current === null || !isValidLoopRange(abLoop)) return null;
  // 0.1の足し算を重ねると12.399999…のような値になるため、整数の刻みに直してから割る
  const time = Math.round((current + deltaSec) * 10) / 10;
  if (time < 0 || (duration !== null && time > duration)) return null;
  const next = { ...abLoop, ...(point === "A" ? { pointA: time } : { pointB: time }) };
  return isValidLoopRange(next) ? next : null;
}

function withLoopEnabled(before: ABLoop, range: Pick<ABLoop, "pointA" | "pointB">): ABLoop {
  return { ...range, enabled: isValidLoopRange(range) && (before.enabled || !isValidLoopRange(before)) };
}

/**
 * 点の設定で反対側の点が解除されたか（設定前は反対側があり、設定後に無くなったか）
 * @param before - 設定前のABループ
 * @param after - applyPoint で設定した後のABループ
 * @param point - 設定した点
 */
export function didClearOppositePoint(before: ABLoop, after: ABLoop, point: "A" | "B"): boolean {
  const opposite = point === "A" ? "pointB" : "pointA";
  return before[opposite] !== null && after[opposite] === null;
}

/**
 * 点を設定したときの読み上げ文。反対側を解除したとき・ループが切り替わったときは、その旨もまとめる
 * @param before - 設定前のABループ
 * @param after - applyPoint で設定した後のABループ
 * @param point - 設定した点
 * @param spokenTime - 設定した時刻の読み上げ表記（例: "25秒"）
 */
export function pointSetAnnouncement(
  before: ABLoop,
  after: ABLoop,
  point: "A" | "B",
  spokenTime: string,
): string {
  const setText = `${point}点を${spokenTime}に設定`;
  if (!didClearOppositePoint(before, after, point)) {
    return !before.enabled && after.enabled ? `${setText}。ABループをオンにしました` : setText;
  }
  const opposite = point === "A" ? "B" : "A";
  const loopTurnedOff = before.enabled && !after.enabled;
  return `${setText}。${opposite}点を解除${loopTurnedOff ? "し、ABループをオフにしました" : "しました"}`;
}
