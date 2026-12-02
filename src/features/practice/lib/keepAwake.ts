/** 練習画面で画面ロックを抑止するときのタグ */
export const PRACTICE_KEEP_AWAKE_TAG = "practice";

/** フレーズ練習中でも、操作も再生も無いままこの時間が経ったら画面ロックの抑止を外す */
export const PRACTICE_IDLE_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * 練習画面で画面の自動ロックを抑止すべきかを返す
 * メトロノームがONなら常に抑止する。フレーズ練習中は、操作も再生も無いまま一定時間経つ（isIdle）までだけ抑止する
 * 動画を読み込んだだけでは抑止しない
 */
export function shouldKeepAwakeDuringPractice(input: {
  hasActivePhrase: boolean;
  metronomeEnabled: boolean;
  isIdle: boolean;
}): boolean {
  return input.metronomeEnabled || (input.hasActivePhrase && !input.isIdle);
}
