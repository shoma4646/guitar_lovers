import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MIN_ONE_SCREEN_BUDGET } from "@/shared/constants/layout";
import { useTabBarContentHeight } from "./useTabBarContentHeight";

/**
 * タブ画面の作業領域が1画面分の高さに足りず、表示を詰める必要があるかを返す。
 * 文字サイズの設定は見ない。広い画面で文字を大きくしている人の表示まで小さくしないため
 */
export function useIsShortScreen(): boolean {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useTabBarContentHeight();
  return height - insets.top - (tabBarHeight + insets.bottom) < MIN_ONE_SCREEN_BUDGET;
}
