import { useCallback } from "react";
import { BackHandler } from "react-native";
import { useFocusEffect } from "expo-router";

/**
 * 画面がフォーカス中で、かつactiveがtrueの間だけ、Androidの戻る操作をonBackに置き換える
 * それ以外のときは既定の動き（前の画面へ戻る・アプリを抜ける）のままにする。iOSでは何もしない
 * @param active - 戻る操作を置き換えたい状態か
 * @param onBack - 戻る操作の代わりに行う処理
 */
export function useHardwareBackWhileFocused(active: boolean, onBack: () => void): void {
  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        onBack();
        return true;
      });
      return () => subscription.remove();
    }, [active, onBack]),
  );
}
