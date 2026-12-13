import { useMetronomeEngine } from "@/features/practice/hooks/useMetronomeEngine";

/**
 * メトロノームの音を鳴らす描画なしの部品。
 * BPM・ON/OFFの変化でここだけが描き直されるよう、練習画面本体とは別の部品にしている。
 */
export function MetronomeEngine(): null {
  useMetronomeEngine();
  return null;
}
