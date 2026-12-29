import { toPracticeDay } from "@/shared/lib/practiceDay";
import { PRACTICE_DRAFT_VERSION, type PracticeDraft } from "@/shared/lib/schemas/practiceDraft";
import type { usePracticeStore } from "@/stores/practice";

const DRAFT_SOURCE_KEYS = [
  "loadedVideoId",
  "videoTitle",
  "abLoop",
  "bookmarks",
  "playbackRate",
  "metronomeBpm",
  "metronomeBeatsPerBar",
  "activePhrasePractice",
  "pendingAttemptId",
  "elapsedMs",
  "practiceStartTime",
] as const;

/** 練習ストアのうち、練習の続きとして端末に保存する部分 */
type DraftSource = Pick<ReturnType<typeof usePracticeStore.getState>, (typeof DRAFT_SOURCE_KEYS)[number]>;

/** 練習の続きとして保存する内容が変わったか */
export function hasDraftSourceChanged(current: DraftSource, previous: DraftSource): boolean {
  return DRAFT_SOURCE_KEYS.some((key) => current[key] !== previous[key]);
}

/** 練習ストアの状態から、端末に保存する練習の続きを作る。動画もタイマーも無ければnull */
export function buildPracticeDraft(state: DraftSource, now: Date): PracticeDraft | null {
  const video =
    state.loadedVideoId === null
      ? null
      : {
          id: state.loadedVideoId,
          title: state.videoTitle,
          abLoop: state.abLoop,
          bookmarks: state.bookmarks,
          playbackRate: state.playbackRate,
          metronomeBpm: state.metronomeBpm,
          metronomeBeatsPerBar: state.metronomeBeatsPerBar,
          activePractice: state.activePhrasePractice,
          pendingAttemptId: state.pendingAttemptId,
        };
  const timer =
    state.practiceStartTime === null && state.elapsedMs === 0
      ? null
      : { elapsedMs: state.elapsedMs, startedAt: state.practiceStartTime };
  if (video === null && timer === null) return null;
  return { version: PRACTICE_DRAFT_VERSION, savedAt: now.toISOString(), video, timer };
}

/** 保存したのと同じ練習日のうちか。日をまたいだ続きは、今日の目標の再計算と食い違うため戻さない */
export function isDraftFromToday(draft: Pick<PracticeDraft, "savedAt">, now: Date): boolean {
  return toPracticeDay(new Date(draft.savedAt)) === toPracticeDay(now);
}
