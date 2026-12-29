/**
 * フレーズ1本の記録シート
 *
 * 上に開始・現在・目標BPMと卒業日の要約、下に練習結果を新しい順に並べる。表示だけで、記録は変えない。
 */

import { useCallback, useMemo } from "react";
import { FlatList, StyleSheet, Text, View, type ListRenderItem } from "react-native";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { Card } from "@/shared/components/molecules/Card";
import { usePracticeDay } from "@/shared/hooks/usePracticeDay";
import { colors, spacing } from "@/shared/theme";
import type { PracticeDay } from "@/shared/lib/practiceDay";
import type { PhraseAttempt } from "@/shared/types/models";
import { attemptRateText, attemptResultText, spokenAttemptResult } from "@/features/progress/lib/attemptText";
import { formatDateShort, formatDurationLong } from "@/features/progress/lib/formatters";
import type { PhraseProgressSummary } from "@/features/progress/lib/phraseProgress";
import { describeRecordDay } from "@/features/progress/lib/recordDay";

/** 最初に描く行数。大きい端末でも開いた直後に見える範囲が埋まる数にする */
const INITIAL_ROW_COUNT = 14;

type Props = {
  visible: boolean;
  onClose: () => void;
  summary: PhraseProgressSummary;
  /** 全フレーズの練習結果。このフレーズの分だけを出す */
  attempts: PhraseAttempt[];
};

export function PhraseHistorySheet({ visible, onClose, summary, attempts }: Props) {
  const { phrase, startBpm, currentBpm, targetBpm, graduatedAt } = summary;
  const today = usePracticeDay();
  const history = useMemo(
    () =>
      attempts
        .filter((attempt) => attempt.phraseId === phrase.id)
        .sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
    [attempts, phrase.id],
  );
  const renderItem = useCallback<ListRenderItem<PhraseAttempt>>(
    ({ item, index }) => <HistoryRow attempt={item} isFirst={index === 0} today={today} />,
    [today],
  );

  return (
    <BottomSheet visible={visible} onClose={onClose} scrollable={false} title={`${phrase.name}の記録`}>
      <View testID="phrase-history-summary" style={styles.summary} accessible>
        <Text style={styles.summaryText}>
          開始 {startBpm}・現在 {currentBpm}・目標 {targetBpm} BPM
        </Text>
        {graduatedAt ? <Text style={styles.summaryText}>{formatDateShort(graduatedAt)} 卒業</Text> : null}
      </View>
      {history.length === 0 ? (
        <Text style={styles.empty}>まだ記録がありません。練習タブで結果を記録するとここに並びます</Text>
      ) : (
        <Card elevation="low" padding={spacing.md} style={styles.listCard}>
          <FlatList
            data={history}
            renderItem={renderItem}
            keyExtractor={attemptKey}
            initialNumToRender={INITIAL_ROW_COUNT}
            style={styles.scroll}
            showsVerticalScrollIndicator={false}
          />
        </Card>
      )}
    </BottomSheet>
  );
}

function attemptKey(attempt: PhraseAttempt): string {
  return attempt.id;
}

function HistoryRow({
  attempt,
  isFirst,
  today,
}: {
  attempt: PhraseAttempt;
  isFirst: boolean;
  today: PracticeDay;
}) {
  const day = describeRecordDay(attempt.date, today);
  const details = [
    attemptRateText(attempt),
    attempt.durationSec === undefined ? undefined : formatDurationLong(attempt.durationSec),
  ].filter((detail) => detail !== undefined);

  return (
    <View
      testID="phrase-history-row"
      style={[styles.row, isFirst ? null : styles.divided]}
      accessible
      accessibilityLabel={`${day.spoken}、${spokenAttemptResult(attempt)}`}
    >
      <Text style={styles.date}>{day.named ?? day.short}</Text>
      <Text style={styles.result}>{attemptResultText(attempt)}</Text>
      {details.length > 0 ? <Text style={styles.details}>{details.join("・")}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  summary: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 12,
    rowGap: 2,
    paddingVertical: spacing.sm,
  },
  summaryText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.onSurface,
    fontVariant: ["tabular-nums"],
  },
  empty: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
    paddingVertical: 24,
  },
  listCard: {
    flexShrink: 1,
    paddingVertical: spacing.xs,
  },
  scroll: {
    flexShrink: 1,
  },
  row: {
    minHeight: 48,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 12,
    rowGap: 2,
    paddingVertical: spacing.xs,
  },
  divided: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  date: {
    minWidth: 40,
    fontSize: 13,
    color: colors.onSurfaceVariant,
    fontVariant: ["tabular-nums"],
  },
  result: {
    flexGrow: 1,
    flexShrink: 1,
    fontSize: 15,
    fontWeight: "700",
    color: colors.onSurface,
    fontVariant: ["tabular-nums"],
  },
  details: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    fontVariant: ["tabular-nums"],
  },
});
