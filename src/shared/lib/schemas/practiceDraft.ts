import { z } from "zod";
import type { ABLoop, Bookmark, TodayGoalBpm } from "@/shared/types/models";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import { BEATS_PER_BAR_OPTIONS } from "@/shared/constants/meter";
import { PLAYBACK_RATES } from "@/shared/constants/playback";
import { practicePhraseSchema } from "./practicePhrase";
import { youtubeVideoIdSchema } from "./youtubeVideoId";

/**
 * 練習の続きの保存形式の版。形式を変えたら上げる
 * 当日限りのデータなので移行はせず、版が違う保存データは捨てる
 */
export const PRACTICE_DRAFT_VERSION = 3;

const bpmSchema = z.number().int().min(BPM_MIN).max(BPM_MAX);

const abLoopSchema = z.object({
  pointA: z.number().nonnegative().nullable(),
  pointB: z.number().nonnegative().nullable(),
  enabled: z.boolean(),
}) satisfies z.ZodType<ABLoop>;

const bookmarkSchema = z.object({
  id: z.string(),
  time: z.number().nonnegative(),
  label: z.string().optional(),
  createdAt: z.iso.datetime(),
}) satisfies z.ZodType<Bookmark>;

const activePracticeSchema = z.object({
  phrase: practicePhraseSchema,
  goalBpm: bpmSchema as unknown as z.ZodType<TodayGoalBpm>,
  targetReps: z.number().int().positive(),
  completedReps: z.number().int().nonnegative(),
  startedAt: z.number().int(),
});

/** 練習の続き（アプリが終了しても戻す練習中の状態）のZodスキーマ。AsyncStorageの読み書きの両方で検証に使う */
export const practiceDraftSchema = z.object({
  version: z.literal(PRACTICE_DRAFT_VERSION),
  /** 最後に保存した日時。同じ日のうちだけ戻すために使う */
  savedAt: z.iso.datetime(),
  /** 読み込んだ動画と、その動画での練習。動画を開いていなければnull */
  video: z
    .object({
      id: youtubeVideoIdSchema,
      title: z.string(),
      abLoop: abLoopSchema,
      bookmarks: z.array(bookmarkSchema),
      playbackRate: z.union(PLAYBACK_RATES.map((rate) => z.literal(rate))),
      /** 結果の記録に使うBPM。戻さないと既定値のBPMで弾けたことになる */
      metronomeBpm: bpmSchema,
      metronomeBeatsPerBar: z.literal(BEATS_PER_BAR_OPTIONS),
      activePractice: activePracticeSchema.nullable(),
      /** 結果記録中のattempt ID。記録の直後に終了しても、戻した後の記録を同じ1件にするために使う */
      pendingAttemptId: z.string().nullable(),
    })
    .nullable(),
  /** 練習タイマー。計測していなければnull */
  timer: z
    .object({
      /** 停止済みの区間の合計（ミリ秒） */
      elapsedMs: z.number().int(),
      /** 計測中の区間の開始時刻（Date.now()）。一時停止中はnull */
      startedAt: z.number().int().nullable(),
    })
    .nullable(),
});

export type PracticeDraft = z.infer<typeof practiceDraftSchema>;
