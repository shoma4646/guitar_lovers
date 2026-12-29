import { AppState } from "react-native";
import * as StoreReview from "expo-store-review";
import { hasOpenSheet } from "@/shared/lib/openSheets";
import { getStoreReviewRequestedAt, markStoreReviewRequested } from "@/shared/services/storage";
import { usePracticeStore } from "@/stores/practice";

/** 評価のお願いを続けて出さない期間 */
const REQUEST_INTERVAL_MS = 60 * 24 * 60 * 60 * 1000;

/** 卒業を記録してからお願いを出すまでに空ける時間。記録の取り消しや卒業一覧の確認に重ねない */
const MIN_ELAPSED_SINCE_GRADUATION_MS = 10_000;

/** 卒業を記録した後で、練習・入力・別の操作の邪魔にならないか */
function isGoodMoment(): boolean {
  const { pendingReviewGraduation, activePhrasePractice, loadedVideoId, practiceStartTime, metronomeEnabled } =
    usePracticeStore.getState();
  return (
    pendingReviewGraduation !== null &&
    Date.now() - pendingReviewGraduation.recordedAt >= MIN_ELAPSED_SINCE_GRADUATION_MS &&
    activePhrasePractice === null &&
    loadedVideoId === null &&
    practiceStartTime === null &&
    !metronomeEnabled &&
    !hasOpenSheet() &&
    AppState.currentState === "active"
  );
}

/**
 * 卒業を記録した後なら、OS標準のストア評価のお願いを1回だけ出す
 * 練習中やシートを開いている間は出さずに次の機会へ回す。前回から60日以内と、出せない環境では、その回のお願いを取りやめる
 * @param isFocused - 呼び出した画面がまだ開いているか
 */
export async function requestStoreReviewAfterGraduation(isFocused: () => boolean): Promise<void> {
  if (!isGoodMoment()) return;
  const { setPendingReviewGraduation } = usePracticeStore.getState();
  try {
    const requestedAt = await getStoreReviewRequestedAt();
    // 端末の時計が戻っていると前回が未来になる。差の大きさで見ないと、その日時を過ぎるまで出なくなる
    const isRecent = requestedAt !== null && Math.abs(Date.now() - Date.parse(requestedAt)) < REQUEST_INTERVAL_MS;
    if (isRecent || !(await StoreReview.isAvailableAsync())) {
      setPendingReviewGraduation(null);
      return;
    }
    // 読み出しを待つ間に練習を始めたり画面を離れたりすることがある
    if (!isFocused() || !isGoodMoment()) return;
    setPendingReviewGraduation(null);
    await StoreReview.requestReview();
    await markStoreReviewRequested();
  } catch (e) {
    console.warn("[review] ストア評価のお願いを出せませんでした", e);
  }
}
