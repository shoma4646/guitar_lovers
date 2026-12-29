import { useEffect } from "react";
import { AppState } from "react-native";
import { getPracticeDraft, savePracticeDraft } from "@/shared/services/storage";
import { buildPracticeDraft, hasDraftSourceChanged, isDraftFromToday } from "@/features/practice/lib/practiceDraft";
import { usePracticeStore } from "@/stores/practice";

/**
 * 現在の練習の続きを端末へ保存する関数を作る
 * 書き込み中に呼ばれた分は1回にまとめ、終わった時点の最新の状態を書く
 */
function createDraftSaver(): () => Promise<void> {
  let isSaving = false;
  let isStale = false;
  return async () => {
    isStale = true;
    if (isSaving) return;
    isSaving = true;
    while (isStale) {
      isStale = false;
      try {
        await savePracticeDraft(buildPracticeDraft(usePracticeStore.getState(), new Date()));
      } catch (e) {
        console.error("[practice] 練習の続きの保存に失敗", e);
      }
    }
    isSaving = false;
  };
}

/** 端末に保存した、今日の練習の続きを読み出す。読めない・日付をまたいでいるときはnull */
async function loadTodayDraft() {
  try {
    const draft = await getPracticeDraft();
    return draft !== null && isDraftFromToday(draft, new Date()) ? draft : null;
  } catch (e) {
    console.error("[practice] 練習の続きの読み込みに失敗", e);
    return null;
  }
}

/**
 * アプリが終了しても練習の続きを戻せるよう、練習中の状態を端末に保存し、起動時に戻す（何も描画しない）
 *
 * 練習の状態はどの画面からも変わるため、ルートレイアウトに1つだけ置く
 */
export function PracticeDraftKeeper() {
  useEffect(() => {
    let isUnmounted = false;
    let unsubscribe: (() => void) | undefined;
    let stopSavingOnBackground: (() => void) | undefined;
    const saveDraft = createDraftSaver();

    void loadTodayDraft().then((draft) => {
      if (isUnmounted) return;
      if (draft !== null) usePracticeStore.getState().restorePracticeDraft(draft);
      usePracticeStore.getState().markPracticeDraftSettled();
      // 読み出し前に保存を始めると、戻す前の空の状態で前回の続きを消してしまう
      unsubscribe = usePracticeStore.subscribe((state, prev) => {
        if (hasDraftSourceChanged(state, prev)) void saveDraft();
      });
      void saveDraft();
      // 裏に回ったまま終了することが多く、その時刻まで練習していたものとして続きを戻すため
      const subscription = AppState.addEventListener("change", (appState) => {
        if (appState === "background") void saveDraft();
      });
      stopSavingOnBackground = () => subscription.remove();
    });

    return () => {
      isUnmounted = true;
      stopSavingOnBackground?.();
      unsubscribe?.();
    };
  }, []);

  return null;
}
