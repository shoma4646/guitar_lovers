import { Text } from "react-native";
import { colors } from "@/shared/theme";
import { formatDuration, formatSpokenDuration, shouldShowHours } from "@/features/practice/lib/formatters";

/** フレーズの保存・編集シートに出す区間の表示 */
export function PhraseRangeLabel({ pointA, pointB }: { pointA: number; pointB: number }) {
  const withHours = shouldShowHours(pointA, pointB);
  return (
    <Text
      testID="save-phrase-range"
      accessibilityLabel={`区間 ${formatSpokenDuration(pointA)}から${formatSpokenDuration(pointB)}`}
      style={{ fontSize: 13, color: colors.onSurfaceVariant, fontVariant: ["tabular-nums"] }}
    >
      区間 {formatDuration(pointA, { withHours })}〜{formatDuration(pointB, { withHours })}
    </Text>
  );
}
