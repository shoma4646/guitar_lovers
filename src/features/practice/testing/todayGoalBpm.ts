import { resolveTodayProgress } from "@/features/practice/lib/progression";
import type { TodayGoalBpm } from "@/shared/types/models";

/** テスト用に、記録の無いフレーズの今日の目標として指定のBPMを resolveTodayProgress から作る */
export function todayGoalBpm(bpm: number): TodayGoalBpm {
  return resolveTodayProgress({ currentBpm: bpm, initialBpm: bpm, targetBpm: bpm }, [], new Date())
    .targetBeforeToday;
}
