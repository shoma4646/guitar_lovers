import { z } from "zod";
import { youtubeVideoIdSchema } from "./youtubeVideoId";

/** 最近視聴した動画のZodスキーマ */
export const recentVideoSchema = z.object({
  videoId: youtubeVideoIdSchema,
  title: z.string(),
  /** 最終視聴日時（ISO 8601形式） */
  lastWatchedAt: z.iso.datetime(),
});

export const recentVideosSchema = z.array(recentVideoSchema);
