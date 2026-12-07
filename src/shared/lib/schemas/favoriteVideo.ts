import { z } from "zod";
import { youtubeVideoIdSchema } from "./youtubeVideoId";

/** お気に入り動画のZodスキーマ */
export const favoriteVideoSchema = z.object({
  id: z.string(),
  videoId: youtubeVideoIdSchema,
  title: z.string(),
  /** 追加日時（ISO 8601形式） */
  addedAt: z.iso.datetime(),
});

export const favoriteVideosSchema = z.array(favoriteVideoSchema);
