import { z } from "zod";
import { youtubeVideoIdSchema } from "./youtubeVideoId";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import { BEATS_PER_BAR_OPTIONS } from "@/shared/constants/meter";
import { PLAYBACK_RATES } from "@/shared/constants/playback";

/** 練習フレーズのZodスキーマ。AsyncStorageの読み書きの両方で検証に使う */
export const practicePhraseSchema = z
  .object({
    id: z.string(),
    videoId: youtubeVideoIdSchema,
    videoTitle: z.string(),
    /** ユーザーが付ける名前（例: 速弾きフレーズ1） */
    name: z.string(),
    /** 区間開始（秒） */
    startSec: z.number().nonnegative(),
    /** 区間終了（秒） */
    endSec: z.number().nonnegative(),
    /** 保存時のBPM。到達BPMは保存せず、この値と「弾けた」記録から求める */
    initialBpm: z.number().int().min(BPM_MIN).max(BPM_MAX),
    /** 目標BPM */
    targetBpm: z.number().int().min(BPM_MIN).max(BPM_MAX),
    /** 区間再生時の再生速度 */
    playbackRate: z.union(PLAYBACK_RATES.map((rate) => z.literal(rate))),
    /** メトロノームの1小節の拍数（任意）。無ければ4拍 */
    beatsPerBar: z.literal(BEATS_PER_BAR_OPTIONS).optional(),
    createdAt: z.iso.datetime(),
    /** 保存時のBPMに到達した日時。記録や編集では変えないため、新しいフレーズではcreatedAtと同じ */
    updatedAt: z.iso.datetime(),
    /** アーカイブ日時（任意）。設定されていれば練習メニュー・上達中の一覧・リマインドの対象から外す（記録と卒業一覧には残す） */
    archivedAt: z.iso.datetime().optional(),
  })
  .refine((phrase) => phrase.startSec < phrase.endSec, {
    message: "区間の終了点は開始点より後である必要があります",
    path: ["endSec"],
  });

export const practicePhrasesSchema = z.array(practicePhraseSchema);
