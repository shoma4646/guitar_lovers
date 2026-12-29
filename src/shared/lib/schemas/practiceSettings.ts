import { z } from "zod";

/** ABループの休みとして選べる秒数 */
export const LOOP_GAP_SECONDS = [0, 1, 2, 3] as const;

/** 練習設定（アプリ全体で1つ）のZodスキーマ。AsyncStorage復元値をパースする */
export const practiceSettingsSchema = z.object({
  /** ABループでB点に来てから、A点で再生し直すまでの休み（秒） */
  loopGapSec: z.literal(LOOP_GAP_SECONDS),
  /** ABループを1周弾き終えるたびに、練習中フレーズの回数を1増やすか */
  countsLoops: z.boolean(),
});

export type PracticeSettings = z.infer<typeof practiceSettingsSchema>;

/** 保存値が無い・読めないときの練習設定 */
export const DEFAULT_PRACTICE_SETTINGS: PracticeSettings = { loopGapSec: 0, countsLoops: true };
