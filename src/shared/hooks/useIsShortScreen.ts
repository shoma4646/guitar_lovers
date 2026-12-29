import { COMPACT_LAYOUT_BUDGET } from "@/shared/constants/layout";
import { useWorkAreaHeight } from "./useWorkAreaHeight";

/**
 * タブ画面の作業領域が低く、主な操作が隠れないように表示を詰める必要があるかを返す。
 * 広い画面で文字を大きくしている人の表示まで小さくしないよう、本文の文字サイズは条件に含めない
 */
export function useIsShortScreen(): boolean {
  return useWorkAreaHeight() < COMPACT_LAYOUT_BUDGET;
}
