import { z } from "zod";
import { youtubeVideoIdSchema } from "./youtubeVideoId";

/** 練習セッションのZodスキーマ。AsyncStorageの読み書きの両方で検証に使う */
export const practiceSessionSchema = z.object({
  id: z.string(),
  /** 練習日時（ISO 8601形式） */
  date: z.iso.datetime(),
  /** 後から付けた記録で、日付だけが正しく時刻は仮のもの */
  timeUnknown: z.literal(true).optional(),
  /** 練習時間（秒）。0秒の記録は練習日に数えてしまうため受け付けない */
  duration: z.number().positive(),
  videoId: youtubeVideoIdSchema.optional(),
  notes: z.string().optional(),
});

export const practiceSessionsSchema = z.array(practiceSessionSchema);
