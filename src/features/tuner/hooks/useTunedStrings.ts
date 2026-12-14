/**
 * チューナーの弦ごとの「チューニング完了」状態を管理するhook
 *
 * ✓は「今合っている」を表すため、合った状態が続いたら付け、ずれた状態が続いたら外す。
 * 画面へフォーカスが戻ったとき・アプリがバックグラウンドから前面に戻ったときは、
 * 離れている間に弦が緩んでいる可能性があるため全弦を未チューニングに戻す。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import {
  msUntilTunedFlip,
  nextTuneHold,
  type NearestString,
  type TuneHold,
} from "@/features/tuner/lib/tunedStrings";

export type { NearestString } from "@/features/tuner/lib/tunedStrings";

const UNTUNED_STRINGS: readonly boolean[] = [false, false, false, false, false, false];

export type TunedStrings = {
  /** 弦ごと（6弦〜1弦の順）のチューニング完了状態 */
  tunedStrings: readonly boolean[];
  /** 全弦を未チューニングに戻す */
  resetTunedStrings: () => void;
};

/**
 * 検出音に最も近い弦の判定から、弦ごとのチューニング完了状態を決める
 * @param nearest - 検出音に最も近い弦。音を拾っていないときは null（無音は「ずれ」として数えない）
 */
export function useTunedStrings(nearest: NearestString | null): TunedStrings {
  const [tunedStrings, setTunedStrings] = useState<readonly boolean[]>(UNTUNED_STRINGS);
  const holdRef = useRef<TuneHold | null>(null);

  const resetTunedStrings = useCallback(() => {
    setTunedStrings(UNTUNED_STRINGS);
    holdRef.current = null;
  }, []);

  useFocusEffect(resetTunedStrings);

  useEffect(() => {
    let wentBackground = false;
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background") {
        wentBackground = true;
      } else if (nextState === "active" && wentBackground) {
        wentBackground = false;
        resetTunedStrings();
      }
    });
    return () => subscription.remove();
  }, [resetTunedStrings]);

  // 検出値は表示と判定が変わったときしか届かないため、同じ判定が続く間も判定できるようタイマーで待つ
  useEffect(() => {
    const now = Date.now();
    const hold = nextTuneHold(holdRef.current, nearest, now);
    holdRef.current = hold;
    if (hold === null) return;
    const remainingMs = msUntilTunedFlip(tunedStrings, hold, now);
    if (remainingMs === null) return;

    const { stringIndex, inTune } = hold;
    const applyJudgement = () =>
      setTunedStrings((prev) => {
        if (prev[stringIndex] === inTune) return prev;
        const next = [...prev];
        next[stringIndex] = inTune;
        return next;
      });
    if (remainingMs <= 0) {
      applyJudgement();
      return;
    }
    const timer = setTimeout(applyJudgement, remainingMs);
    return () => clearTimeout(timer);
  }, [nearest, tunedStrings]);

  return { tunedStrings, resetTunedStrings };
}
