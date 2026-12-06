import { Pressable, Text } from "react-native";
import { Icon } from "@/shared/components/atoms/Icon";
import { colors, radius } from "@/shared/theme";
import { usePracticeTimerSeconds } from "@/features/practice/hooks/usePracticeTimerSeconds";
import { formatDuration, formatSpokenDuration } from "@/features/practice/lib/formatters";

type Props = {
  /** 押したときに呼ぶ（タイマーを止める・記録するための道具シートを開く） */
  onPress: () => void;
};

/** 練習タイマーの計測中だけ、経過時間を小さな帯で表示する。止まっていれば何も描かない */
export function PracticeTimerIndicator({ onPress }: Props) {
  const { seconds, isRunning } = usePracticeTimerSeconds();
  if (!isRunning) return null;

  return (
    <Pressable
      testID="practice-timer-indicator"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`練習タイマー計測中、${formatSpokenDuration(seconds)}`}
      accessibilityHint="メトロノーム・タイマーを開きます"
      style={{
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        minHeight: 32,
        paddingHorizontal: 12,
        borderRadius: radius.full,
        backgroundColor: colors.surfaceContainerLow,
      }}
    >
      <Icon name="timer" size={16} color={colors.primary} />
      <Text
        style={{ flexShrink: 1, fontSize: 13, fontWeight: "700", color: colors.primary, fontVariant: ["tabular-nums"] }}
        maxFontSizeMultiplier={1.3}
        numberOfLines={1}
      >
        計測中 {formatDuration(seconds)}
      </Text>
    </Pressable>
  );
}
