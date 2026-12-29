import { useWindowDimensions } from "react-native";
import { PHONE_MAX_WIDTH } from "@/shared/constants/layout";
import { useWorkAreaHeight } from "@/shared/hooks/useWorkAreaHeight";

/**
 * スマートフォンより広い画面で、動画の下の操作まで1画面に収まる動画の高さの上限を返す。スマートフォンの幅では上限なし
 * @param minBudget - 今の表示を1画面に収めるのに必要な作業領域の高さ
 */
export function useWideScreenVideoMaxHeight(minBudget: number): number | undefined {
  const { width } = useWindowDimensions();
  const spare = useWorkAreaHeight() - minBudget;
  if (width <= PHONE_MAX_WIDTH) return undefined;
  return Math.round(PHONE_MAX_WIDTH * (9 / 16)) + Math.floor(spare);
}
