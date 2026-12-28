import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COMPACT_LAYOUT_BUDGET } from "@/shared/constants/layout";
import { useTabBarContentHeight } from "./useTabBarContentHeight";

/**
 * タブ画面の作業領域が低く、主な操作が隠れないように表示を詰める必要があるかを返す。
 * 広い画面で文字を大きくしている人の表示まで小さくしないよう、本文の文字サイズは条件に含めない
 */
export function useIsShortScreen(): boolean {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useTabBarContentHeight();
  return height - insets.top - (tabBarHeight + insets.bottom) < COMPACT_LAYOUT_BUDGET;
}
