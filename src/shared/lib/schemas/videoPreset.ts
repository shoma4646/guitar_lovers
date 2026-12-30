import { z } from "zod";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import { youtubeVideoIdSchema } from "./youtubeVideoId";

/** プリセット動画のカテゴリ一覧 */
export const PRESET_CATEGORIES = [
  "chord",
  "scale",
  "fingerpicking",
  "strumming",
  "technique",
] as const;

/** プリセット動画に付ける見本の区間（秒）と、その区間を練習するBPMのZodスキーマ */
export const presetLoopSchema = z
  .object({
    startSec: z.number().nonnegative(),
    endSec: z.number(),
    bpm: z.number().int().min(BPM_MIN).max(BPM_MAX),
  })
  .refine((loop) => loop.startSec < loop.endSec, "endSecはstartSecより後にする");

/** プリセット動画のZodスキーマ。loopが不正なら、動画は残してloopだけを除く */
export const videoPresetSchema = z.object({
  id: z.string(),
  videoId: youtubeVideoIdSchema,
  title: z.string(),
  category: z.enum(PRESET_CATEGORIES),
  thumbnail: z.string().optional(),
  loop: presetLoopSchema.optional().catch((ctx) => {
    console.error("[videoPresetSchema] 見本の区間が不正なため無視する", ctx.issues);
    return undefined;
  }),
});
