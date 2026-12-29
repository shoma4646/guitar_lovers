import { z } from "zod";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import { PLAYBACK_RATES } from "@/shared/constants/playback";

/** フレーズ練習結果のZodスキーマ。AsyncStorageの読み書きの両方で検証に使う */
export const phraseAttemptSchema = z.object({
  id: z.string(),
  phraseId: z.string(),
  /** 練習日時（ISO 8601形式） */
  date: z.iso.datetime(),
  /** その回のBPM */
  bpm: z.number().int().min(BPM_MIN).max(BPM_MAX),
  /** 結果。ok=弾けた / partial=あやしい / ng=弾けなかった */
  result: z.enum(["ok", "partial", "ng"]),
  // 必須にすると回数を持たない既存レコードがreadListで全件退避される
  /** その回に弾いた回数（任意） */
  reps: z.number().int().positive().optional(),
  /** この記録のBPMを到達BPMの新しい基準にしたか（任意。resultがokのときだけ効く） */
  rebased: z.boolean().optional(),
  /** 記録したときに出していた今日の目標BPM（任意）。基準を置き直した記録には付けない */
  goalBpm: z.number().int().min(BPM_MIN).max(BPM_MAX).optional(),
  /** フレーズを始めてから結果の記録を始めるまでの秒数（任意） */
  durationSec: z.number().int().positive().optional(),
  /** 記録したときの動画の再生速度（任意） */
  playbackRate: z.union(PLAYBACK_RATES.map((rate) => z.literal(rate))).optional(),
});

export const phraseAttemptsSchema = z.array(phraseAttemptSchema);
