import * as StoreReview from "expo-store-review";
import { getStoreReviewRequestedAt, markStoreReviewRequested } from "@/shared/services/storage";
import { usePracticeStore } from "@/stores/practice";

/** 評価のお願いを続けて出さない期間 */
const REQUEST_INTERVAL_MS = 60 * 24 * 60 * 60 * 1000;

/**
 * 卒業を記録した後なら、OS標準のストア評価のお願いを1回だけ出す
 * 練習中は出さずに次の機会へ回す。前回から60日以内と、出せない環境では、その回のお願いを取りやめる
 */
export async function requestStoreReviewAfterGraduation(): Promise<void> {
  const { storeReviewReady, activePhrasePractice, setStoreReviewReady } = usePracticeStore.getState();
  if (!storeReviewReady || activePhrasePractice !== null) return;
  setStoreReviewReady(false);
  try {
    const requestedAt = await getStoreReviewRequestedAt();
    // 端末の時計が戻っていると前回が未来になる。差の大きさで見ないと、その日時を過ぎるまで出なくなる
    if (requestedAt !== null && Math.abs(Date.now() - Date.parse(requestedAt)) < REQUEST_INTERVAL_MS) return;
    if (!(await StoreReview.isAvailableAsync())) return;
    await markStoreReviewRequested();
    await StoreReview.requestReview();
  } catch (e) {
    console.warn("[review] ストア評価のお願いを出せませんでした", e);
  }
}
