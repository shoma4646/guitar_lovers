import { Platform, useWindowDimensions } from "react-native";
import { tabBarContentHeight } from "@/shared/constants/layout";

/** 下部タブのラベルが端末の文字サイズに合わせて大きくなるか。iOSは長押しの拡大表示で読ませるため大きくならない */
export function scalesTabLabel(): boolean {
  return Platform.OS !== "ios";
}

/** 今の文字サイズ設定での、タブバーのうちホームインジケータを除いた高さを返す */
export function useTabBarContentHeight(): number {
  const { fontScale } = useWindowDimensions();
  return tabBarContentHeight(scalesTabLabel() ? fontScale : 1);
}
