import { useWindowDimensions } from "react-native";
import {
  MAX_ONE_SCREEN_FONT_SCALE,
  MIN_ONE_SCREEN_BUDGET,
} from "@/shared/constants/layout";
import { useWorkAreaHeight } from "./useWorkAreaHeight";

/**
 * タブ画面の作業領域の高さと文字サイズ設定から、スクロールなしの1画面に収まるかを返す
 * @param minBudget - 1画面に収めるのに必要な作業領域の高さ（既定は MIN_ONE_SCREEN_BUDGET）
 */
export function useFitsOneScreen(minBudget: number = MIN_ONE_SCREEN_BUDGET): boolean {
  const { fontScale } = useWindowDimensions();
  return useWorkAreaHeight() >= minBudget && fontScale <= MAX_ONE_SCREEN_FONT_SCALE;
}
