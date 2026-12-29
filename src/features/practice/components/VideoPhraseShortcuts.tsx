/** 開いている動画に保存済みのフレーズを並べ、押すとその練習を始める行 */

import { Pressable, ScrollView, Text, View } from "react-native";
import { SectionLabel } from "@/shared/components/atoms/SectionLabel";
import { colors, radius } from "@/shared/theme";
import type { TodayMenuEntry } from "@/features/practice/lib/progression";

type Props = {
  entries: TodayMenuEntry[];
  onStart: (entry: TodayMenuEntry) => void;
};

export function VideoPhraseShortcuts({ entries, onStart }: Props) {
  if (entries.length === 0) return null;
  return (
    <View testID="video-phrase-shortcuts" style={{ gap: 4 }}>
      <SectionLabel>{`この動画の保存済みフレーズ（${entries.length}本）`}</SectionLabel>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {entries.map((entry) => {
          const goalBpm = entry.today.targetBeforeToday;
          return (
            <Pressable
              key={entry.phrase.id}
              onPress={() => onStart(entry)}
              accessibilityRole="button"
              accessibilityLabel={`${entry.phrase.name}を練習、今日の目標${goalBpm} BPM`}
              className="active:opacity-80"
              style={{
                minHeight: 44,
                maxWidth: 240,
                paddingHorizontal: 14,
                borderRadius: radius.md,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                backgroundColor: colors.primaryFixed,
              }}
            >
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
                style={{ flexShrink: 1, fontSize: 14, fontWeight: "700", color: colors.onPrimaryFixedVariant }}
              >
                {entry.phrase.name}
              </Text>
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
                style={{
                  flexShrink: 0,
                  fontSize: 13,
                  fontWeight: "600",
                  color: colors.onPrimaryFixedVariant,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {goalBpm} BPM
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
