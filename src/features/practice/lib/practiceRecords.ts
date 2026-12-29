import type { BeatsPerBar } from "@/shared/constants/meter";
import type { PlaybackRate } from "@/shared/constants/playback";
import { provisionalVideoTitle } from "@/shared/lib/videoTitle";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import type { SavePhraseInput } from "./parsePhraseDraft";

/** 練習フレーズとして保存するデータを組み立てる。区間・速度・BPMは丸めずそのまま入れる */
export function buildPracticePhrase(params: {
  id: string;
  input: SavePhraseInput & { beatsPerBar?: BeatsPerBar };
  range: { pointA: number; pointB: number };
  video: { videoId: string; title: string };
  playbackRate: PlaybackRate;
  now: string;
}): PracticePhrase {
  const { id, input, range, video, playbackRate, now } = params;
  return {
    id,
    videoId: video.videoId,
    videoTitle: video.title || provisionalVideoTitle(video.videoId),
    name: input.name,
    startSec: range.pointA,
    endSec: range.pointB,
    initialBpm: input.currentBpm,
    targetBpm: input.targetBpm,
    playbackRate,
    ...(input.beatsPerBar !== undefined ? { beatsPerBar: input.beatsPerBar } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

/** フレーズ練習の結果として保存する記録を組み立てる。弾いた回数が0なら reps を、練習時間が0秒か不明なら durationSec を持たない */
export function buildPhraseAttempt(params: {
  id: string;
  phraseId: string;
  date: string;
  bpm: number;
  result: PhraseAttempt["result"];
  completedReps: number;
  /** このBPMを到達BPMの新しい基準にするか */
  rebased: boolean;
  /** 今日の目標BPM。記録を読めておらず分からなければundefined */
  goalBpm: number | undefined;
  /** 練習した秒数。分からなければnull */
  durationSec: number | null;
  /** 記録するときに選んでいる再生速度 */
  playbackRate: PlaybackRate;
}): PhraseAttempt {
  const { id, phraseId, date, bpm, result, completedReps, rebased, goalBpm, durationSec, playbackRate } =
    params;
  return {
    id,
    phraseId,
    date,
    bpm,
    result,
    // repsは正の整数のみ保存できる（0を渡すと記録の保存自体が失敗する）
    ...(completedReps > 0 ? { reps: completedReps } : {}),
    // 置き直す前の目標を残すと、置き直したBPMより高い目標がその日の目標になる
    ...(rebased ? { rebased } : goalBpm !== undefined ? { goalBpm } : {}),
    ...(durationSec !== null && durationSec > 0 ? { durationSec } : {}),
    playbackRate,
  };
}
