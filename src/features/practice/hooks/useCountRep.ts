import { useCallback, useRef } from "react";
import { AccessibilityInfo } from "react-native";
import * as Haptics from "expo-haptics";
import { usePracticeStore } from "@/stores/practice";

/**
 * 練習中フレーズの弾き終えた回数を1増やし、振動と読み上げで伝える関数を返す。練習中でなければ何もしない
 * 目安の回数に達したことは、1回の練習につき一度だけ伝える
 */
export function useCountRep(): () => void {
  const incrementCompletedReps = usePracticeStore((s) => s.incrementCompletedReps);
  const reachedStartedAtRef = useRef<number | null>(null);

  return useCallback(() => {
    const practice = usePracticeStore.getState().activePhrasePractice;
    if (!practice) return;
    const { targetReps, startedAt } = practice;
    const nextReps = incrementCompletedReps();
    void Haptics.selectionAsync();
    const isFirstReach = nextReps === targetReps && reachedStartedAtRef.current !== startedAt;
    if (!isFirstReach) {
      AccessibilityInfo.announceForAccessibility(`${nextReps}回`);
      return;
    }
    reachedStartedAtRef.current = startedAt;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    // 続けて2回読み上げると iOS では後の読み上げが前を打ち切るため、1回にまとめる
    AccessibilityInfo.announceForAccessibility(
      `${nextReps}回。目安の${targetReps}回に達しました。終了で記録できます`,
    );
  }, [incrementCompletedReps]);
}
