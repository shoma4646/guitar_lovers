import { useEffect, useState } from "react";
import { usePracticeStore } from "@/stores/practice";

/**
 * 練習タイマーの現在の計測秒数と、計測中かどうかを返す。計測中は1秒ごとに更新する
 */
export function usePracticeTimerSeconds(): { seconds: number; isRunning: boolean } {
  const elapsedSeconds = usePracticeStore((s) => s.elapsedSeconds);
  const practiceStartTime = usePracticeStore((s) => s.practiceStartTime);
  const [seconds, setSeconds] = useState(elapsedSeconds);
  const isRunning = practiceStartTime !== null;

  useEffect(() => {
    if (practiceStartTime === null) {
      setSeconds(elapsedSeconds);
      return;
    }
    const tick = () => setSeconds(elapsedSeconds + Math.floor((Date.now() - practiceStartTime) / 1000));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [elapsedSeconds, practiceStartTime]);

  return { seconds, isRunning };
}
