import type { PlaybackRate } from "@/shared/constants/playback";
import type { PhraseAttempt } from "@/shared/types/models";

/** 練習結果の表示名 */
export const RESULT_LABELS: Record<PhraseAttempt["result"], string> = {
  ok: "弾けた",
  partial: "あやしい",
  ng: "弾けなかった",
};

/** 再生速度の表記（例: "0.75x"） */
export function playbackRateText(rate: PlaybackRate): string {
  return `${rate}x`;
}

/** 再生速度の読み上げ表記（例: "0.75倍速"） */
export function spokenPlaybackRate(rate: PlaybackRate): string {
  return `${rate}倍速`;
}
