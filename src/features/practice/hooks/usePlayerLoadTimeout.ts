import { useEffect } from "react";
import { AppState } from "react-native";

/** プレイヤーの準備完了をこの時間待っても届かなければ、読み込みに失敗したとみなす */
export const PLAYER_LOAD_TIMEOUT_MS = 15 * 1000;

/**
 * プレイヤーの読み込み中がPLAYER_LOAD_TIMEOUT_MS続いたらonTimeoutを呼ぶ。
 * アプリが裏に回っている間は数えず、前面に戻った時点から数え直す
 * @param isLoading - プレイヤーの準備完了を待っているか
 * @param onTimeout - 時間切れを受け取る関数。変わるたびに数え直すため、同じ関数を渡し続ける
 */
export function usePlayerLoadTimeout(isLoading: boolean, onTimeout: () => void): void {
  useEffect(() => {
    if (!isLoading) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const start = () => {
      timer ??= setTimeout(onTimeout, PLAYER_LOAD_TIMEOUT_MS);
    };
    const stop = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    if (AppState.currentState !== "background") start();
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background") stop();
      else if (nextState === "active") start();
    });
    return () => {
      stop();
      subscription.remove();
    };
  }, [isLoading, onTimeout]);
}
