import type { PhraseAttempt } from "@/shared/types/models";
import { playbackRateText, RESULT_LABELS, spokenPlaybackRate } from "@/features/practice/lib/resultText";
import { formatDurationLong } from "@/features/progress/lib/formatters";

/** 練習結果1件の要約（例: "115 BPM 弾けた ×3回"）。回数の無い記録では回数を出さない */
export function attemptResultText({ bpm, result, reps }: PhraseAttempt): string {
  return `${bpm} BPM ${RESULT_LABELS[result]}${reps === undefined ? "" : ` ×${reps}回`}`;
}

/** 練習結果1件の読み上げ文（例: "115 BPM、弾けた、3回、0.75倍速、練習15分"）。記録に無い項目は省く */
export function spokenAttemptResult({ bpm, result, reps, playbackRate, durationSec }: PhraseAttempt): string {
  return [
    `${bpm} BPM`,
    RESULT_LABELS[result],
    ...(reps === undefined ? [] : [`${reps}回`]),
    ...(playbackRate === undefined ? [] : [spokenPlaybackRate(playbackRate)]),
    ...(durationSec === undefined ? [] : [`練習${formatDurationLong(durationSec)}`]),
  ].join("、");
}

/** 練習結果1件の再生速度（例: "0.75x"）。記録に無ければundefined */
export function attemptRateText({ playbackRate }: PhraseAttempt): string | undefined {
  return playbackRate === undefined ? undefined : playbackRateText(playbackRate);
}
