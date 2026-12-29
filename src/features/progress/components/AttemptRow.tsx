/**
 * 「最近の記録」に並ぶ、フレーズの練習結果1件の行
 *
 * 左に日付・フレーズ名・結果、右に練習時間と「今日」「昨日」を出す（SessionRowと同じ並び）。
 */

import { memo } from "react";
import { StyleSheet, Text, View, type TextStyle } from "react-native";
import { shallow } from "zustand/shallow";
import { colors, spacing } from "@/shared/theme";
import type { PracticeDay } from "@/shared/lib/practiceDay";
import type { PhraseAttempt } from "@/shared/types/models";
import { attemptRateText, attemptResultText, spokenAttemptResult } from "@/features/progress/lib/attemptText";
import { formatDurationLong } from "@/features/progress/lib/formatters";
import { describeRecordDay } from "@/features/progress/lib/recordDay";

type Props = {
  attempt: PhraseAttempt;
  phraseName: string;
  /** 一覧の先頭行か。先頭以外は上に区切り線を引く */
  isFirst: boolean;
  /** 今日の練習日。「今日」「昨日」の判定に使う */
  today: PracticeDay;
};

// 読み直した記録は内容が同じでも別のオブジェクトになるため、参照ではなく中身で比べる
function areRowPropsEqual(
  { attempt: prevAttempt, ...prevRest }: Props,
  { attempt: nextAttempt, ...nextRest }: Props,
): boolean {
  return shallow(prevAttempt, nextAttempt) && shallow(prevRest, nextRest);
}

/** フレーズの練習結果1件の行。表示内容が変わらない限り描き直さない */
export const AttemptRow = memo(function AttemptRow({ attempt, phraseName, isFirst, today }: Props) {
  const day = describeRecordDay(attempt.date, today);
  const rate = attemptRateText(attempt);

  return (
    <View
      testID="attempt-row"
      style={[styles.row, isFirst ? null : styles.divided]}
      accessible
      accessibilityLabel={[day.spoken, phraseName, spokenAttemptResult(attempt)].join("、")}
    >
      <View style={styles.info}>
        <Text className="text-body-lg" style={textStyle.date} numberOfLines={1}>
          {day.short}
        </Text>
        <Text className="text-label-sm" style={textStyle.phraseName} numberOfLines={1}>
          {phraseName}
        </Text>
        <Text className="text-caption" style={textStyle.sub}>
          {attemptResultText(attempt)}
          {rate ? `・${rate}` : ""}
        </Text>
      </View>
      <View style={styles.rightCol}>
        {attempt.durationSec !== undefined ? (
          <Text className="text-body-md" style={textStyle.duration}>
            {formatDurationLong(attempt.durationSec)}
          </Text>
        ) : null}
        {day.named ? (
          <Text className="text-label-sm" style={textStyle.sub} numberOfLines={1}>
            {day.named}
          </Text>
        ) : null}
      </View>
    </View>
  );
}, areRowPropsEqual);

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    minHeight: 56,
    paddingVertical: spacing.xs,
    gap: spacing.md,
  },
  divided: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  rightCol: {
    alignItems: "flex-end",
  },
});

// classNameの文字サイズと併用するため、StyleSheetに入れない（Web版ではclassNameの太さが優先されてしまう）
const textStyle = {
  date: {
    color: colors.onSurface,
    fontWeight: "700",
  },
  phraseName: {
    color: colors.onSurface,
    fontWeight: "600",
    marginTop: 2,
  },
  sub: {
    color: colors.onSurfaceVariant,
    fontWeight: "600",
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  duration: {
    color: colors.onSurface,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
} satisfies Record<string, TextStyle>;
