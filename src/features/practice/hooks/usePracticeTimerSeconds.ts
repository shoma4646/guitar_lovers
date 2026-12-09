import { useEffect, useState } from "react";
import { practiceTimerSeconds, usePracticeStore } from "@/stores/practice";

/**
 * 練習タイマーの現在の計測秒数と、計測中かどうかを返す。計測中は1秒ごとに更新する
 */
export function usePracticeTimerSeconds(): { seconds: number; isRunning: boolean } {
  const elapsedMs = usePracticeStore((s) => s.elapsedMs);
  const practiceStartTime = usePracticeStore((s) => s.practiceStartTime);
  const [seconds, setSeconds] = useState(() => practiceTimerSeconds({ elapsedMs, practiceStartTime }, Date.now()));
  const isRunning = practiceStartTime !== null;

  useEffect(() => {
    const tick = () => setSeconds(practiceTimerSeconds({ elapsedMs, practiceStartTime }, Date.now()));
    tick();
    if (practiceStartTime === null) return;
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [elapsedMs, practiceStartTime]);

  return { seconds, isRunning };
}
