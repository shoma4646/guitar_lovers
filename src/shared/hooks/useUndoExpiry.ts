import { useEffect, useRef } from "react";
import { AccessibilityInfo } from "react-native";
import { useScreenReaderEnabled } from "./useScreenReaderEnabled";

/** 取り消しを受け付ける最短の時間 */
export const UNDO_DURATION_MS = 5000;

/**
 * 取り消し待ちの項目（pending）がある間、5秒とOSの推奨時間の長い方が経ったら expire を呼ぶ。
 * pending が別の値に変わると数え直す。スクリーンリーダー有効時は時間では呼ばない
 */
export function useUndoExpiry(pending: unknown, expire: () => void): void {
  const screenReaderEnabled = useScreenReaderEnabled();
  const expireRef = useRef(expire);

  useEffect(() => {
    expireRef.current = expire;
  }, [expire]);

  // 読み上げ利用者はトーストまでフォーカスを運ぶ速さが人によって違うため、時間では消さない
  useEffect(() => {
    if (pending == null || screenReaderEnabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void AccessibilityInfo.getRecommendedTimeoutMillis(UNDO_DURATION_MS).then((recommendedMs) => {
      if (cancelled) return;
      timer = setTimeout(() => expireRef.current(), Math.max(UNDO_DURATION_MS, recommendedMs));
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pending, screenReaderEnabled]);
}
