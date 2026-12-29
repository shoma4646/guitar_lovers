import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { msUntilNextPracticeDay, toPracticeDay, type PracticeDay } from "@/shared/lib/practiceDay";

/** 切り替わりの時刻ちょうどに発火したタイマーが前の日と判定しないための余裕 */
const BOUNDARY_MARGIN_MS = 1000;

/**
 * 今日の練習日 "YYYY-MM-DD" を返す。
 * 次に練習日が切り替わる 4:00 と、アプリが前面に戻ったときに値を更新する
 */
export function usePracticeDay(): PracticeDay {
  const [day, setDay] = useState(() => toPracticeDay(new Date()));

  useEffect(() => {
    const refresh = () => setDay(toPracticeDay(new Date()));
    let timer: ReturnType<typeof setTimeout>;
    const scheduleNextDay = () => {
      timer = setTimeout(() => {
        refresh();
        scheduleNextDay();
      }, msUntilNextPracticeDay(new Date()) + BOUNDARY_MARGIN_MS);
    };
    scheduleNextDay();

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  return day;
}
