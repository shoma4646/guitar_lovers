import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTabBarContentHeight } from "./useTabBarContentHeight";

/** タブ画面の作業領域の高さ（ウィンドウの高さから上下の安全領域とタブバーを除いた分）を返す */
export function useWorkAreaHeight(): number {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useTabBarContentHeight();
  return height - insets.top - (tabBarHeight + insets.bottom);
}
