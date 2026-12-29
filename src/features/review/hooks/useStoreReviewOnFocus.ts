import { useCallback } from "react";
import { useFocusEffect } from "expo-router";
import { requestStoreReviewAfterGraduation } from "../services/requestStoreReview";

/** タブを開いてから評価のお願いを出すまでの時間。画面の切り替えと重ねず、開いた画面を見てから出す */
const REQUEST_DELAY_MS = 1000;

/** 卒業を記録した後、この画面を次に開いたときにストア評価のお願いを出す。出す前に離れたら次の機会へ回す */
export function useStoreReviewOnFocus(): void {
  useFocusEffect(
    useCallback(() => {
      let isFocused = true;
      const timer = setTimeout(() => void requestStoreReviewAfterGraduation(() => isFocused), REQUEST_DELAY_MS);
      return () => {
        isFocused = false;
        clearTimeout(timer);
      };
    }, []),
  );
}
