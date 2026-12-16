import { Text, type StyleProp, type TextStyle } from "react-native";
import { usePracticeTimerSeconds } from "@/features/practice/hooks/usePracticeTimerSeconds";
import { formatDuration, formatSpokenDuration } from "@/features/practice/lib/formatters";

type Props = {
  style: StyleProp<TextStyle>;
  /** 文字サイズ設定による拡大率の上限。省略すると制限しない */
  maxFontSizeMultiplier?: number;
};

/** 練習タイマーの経過時間。計測中の1秒ごとの描き直しをこの部品だけに留める */
export function PracticeTimerText({ style, maxFontSizeMultiplier }: Props) {
  const { seconds } = usePracticeTimerSeconds();

  return (
    <Text
      style={style}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      accessibilityLabel={`練習タイマー ${formatSpokenDuration(seconds)}`}
    >
      {formatDuration(seconds)}
    </Text>
  );
}
