/** 保存する区間を0.1秒ずつ前後にずらして整える行 */

import { Pressable, Text, View } from "react-native";
import { colors, radius } from "@/shared/theme";
import { NUDGE_SEC } from "@/features/practice/lib/abLoop";
import {
  formatDurationTenths,
  formatSpokenDurationTenths,
  shouldShowHours,
} from "@/features/practice/lib/formatters";

type Point = "A" | "B";

type Props = {
  pointA: number;
  pointB: number;
  /** その向きに動かせるか。動かせないボタンは押せなくする */
  canNudge: (point: Point, deltaSec: number) => boolean;
  onNudge: (point: Point, deltaSec: number) => void;
};

export function PhraseRangeEditor({ pointA, pointB, canNudge, onNudge }: Props) {
  const withHours = shouldShowHours(pointA, pointB);
  const row = (point: Point, time: number) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Text
        testID={`save-phrase-point-${point}`}
        accessibilityLabel={`${point}点 ${formatSpokenDurationTenths(time)}`}
        maxFontSizeMultiplier={1.3}
        style={{ flex: 1, fontSize: 15, fontWeight: "700", color: colors.onSurface, fontVariant: ["tabular-nums"] }}
      >
        {point} {formatDurationTenths(time, { withHours })}
      </Text>
      {([-NUDGE_SEC, NUDGE_SEC] as const).map((delta) => {
        const disabled = !canNudge(point, delta);
        return (
          <Pressable
            key={delta}
            onPress={() => onNudge(point, delta)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            accessibilityLabel={`${point}点を0.1秒${delta < 0 ? "前" : "後ろ"}へ`}
            style={{
              minWidth: 72,
              minHeight: 44,
              paddingHorizontal: 8,
              borderRadius: radius.md,
              alignItems: "center",
              justifyContent: "center",
              opacity: disabled ? 0.4 : 1,
              backgroundColor: colors.surfaceContainer,
            }}
          >
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
              style={{ fontSize: 13, fontWeight: "700", color: colors.onSurface }}
            >
              {delta < 0 ? "−" : "+"}0.1秒
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
  return (
    <View testID="save-phrase-range" style={{ gap: 8 }}>
      <Text style={{ fontSize: 12, fontWeight: "600", color: colors.onSurfaceVariant }}>区間（押すとその位置から再生）</Text>
      {row("A", pointA)}
      {row("B", pointB)}
    </View>
  );
}
