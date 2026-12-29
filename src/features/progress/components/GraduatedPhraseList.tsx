/**
 * 卒業したフレーズの一覧
 *
 * 名前の前にトロフィーバッジを付け、色以外の手がかりでも卒業と分かるようにする。
 * データ取得は呼び出し側（画面・シート）が `usePhraseProgressSummaries` で行う。
 */

import { View, Text, StyleSheet, type LayoutChangeEvent } from "react-native";
import { colors, textStyles } from "@/shared/theme";
import { semantic } from "@/shared/theme/semantic";
import { Button } from "@/shared/components/atoms/Button";
import { Icon } from "@/shared/components/atoms/Icon";
import { canRaiseTarget } from "@/features/practice/lib/phraseEdit";
import type { GraduatedPhraseSummary } from "@/features/progress/lib/phraseProgress";
import type { PracticePhrase } from "@/shared/types/models";

type Props = {
  items: GraduatedPhraseSummary[];
  /** 行の「目標を上げる」を押したときに呼ぶ */
  onRaiseTarget: (phrase: PracticePhrase) => void;
  /** 表示する最大件数。未指定なら全件表示する（全件シート用） */
  maxItems?: number;
  /** 先頭行の高さを測ったときに呼ばれる。表示行数を決める側が行の実測値を使うためのもの */
  onRowLayout?: (height: number) => void;
};

function formatMonthDay(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function GraduatedPhraseList({ items, onRaiseTarget, maxItems, onRowLayout }: Props) {
  const visible = maxItems !== undefined ? items.slice(0, maxItems) : items;

  if (visible.length === 0) {
    return <Text style={styles.empty}>卒業したフレーズはまだありません</Text>;
  }

  return (
    <View>
      {visible.map((summary, index) => (
        <GraduatedPhraseRow
          key={summary.phrase.id}
          summary={summary}
          onRaiseTarget={onRaiseTarget}
          onLayout={
            index === 0 && onRowLayout
              ? (event) => onRowLayout(event.nativeEvent.layout.height)
              : undefined
          }
        />
      ))}
    </View>
  );
}

function GraduatedPhraseRow({
  summary,
  onRaiseTarget,
  onLayout,
}: {
  summary: GraduatedPhraseSummary;
  onRaiseTarget: (phrase: PracticePhrase) => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const { phrase, startBpm, currentBpm, targetBpm, graduatedAt } = summary;
  const isArchived = phrase.archivedAt !== undefined;

  return (
    <View testID="graduated-phrase-row" style={styles.row} onLayout={onLayout}>
      <View
        style={styles.summary}
        accessible
        accessibilityLabel={`${phrase.name}、${formatMonthDay(graduatedAt)}に卒業、開始${startBpm}、現在${currentBpm}、目標${targetBpm}BPM${isArchived ? "、アーカイブ済み" : ""}`}
      >
        <View style={styles.topRow}>
          <View testID="graduated-badge" style={styles.badge}>
            <Icon name="trophy" size={12} color={semantic.graduated} />
            <Text style={styles.badgeText} maxFontSizeMultiplier={1.3}>
              卒業
            </Text>
          </View>
          <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {phrase.name}
          </Text>
          <Text style={styles.start} maxFontSizeMultiplier={1.3}>
            開始 {startBpm}
          </Text>
        </View>
        <View testID="graduated-phrase-numbers" style={styles.bottomRow}>
          <Text style={styles.range} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            現在 {currentBpm} / 目標 {targetBpm}
          </Text>
          <Text style={styles.date} maxFontSizeMultiplier={1.3}>
            {formatMonthDay(graduatedAt)} 卒業{isArchived ? "・アーカイブ済み" : ""}
          </Text>
        </View>
      </View>
      {!isArchived && canRaiseTarget(currentBpm, targetBpm) ? (
        <Button
          label="目標を上げる"
          variant="ghost"
          size="sm"
          accessibilityLabel={`${phrase.name}の目標を上げる`}
          onPress={() => onRaiseTarget(phrase)}
          style={styles.raiseButton}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
  },
  row: {
    minHeight: 56,
    paddingVertical: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  summary: {
    flex: 1,
    gap: 4,
  },
  raiseButton: {
    paddingHorizontal: 0,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    minHeight: 18,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 9999,
    backgroundColor: semantic.graduatedContainer,
  },
  badgeText: {
    ...textStyles.labelXs,
    fontWeight: "800",
    color: semantic.graduated,
  },
  name: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
    color: colors.onSurface,
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    columnGap: 8,
    rowGap: 2,
  },
  start: {
    flexShrink: 0,
    ...textStyles.labelXs,
    color: colors.onSurfaceVariant,
    fontVariant: ["tabular-nums"],
  },
  range: {
    flexShrink: 1,
    fontSize: 13,
    color: colors.onSurfaceVariant,
    fontVariant: ["tabular-nums"],
  },
  date: {
    flexShrink: 0,
    fontSize: 13,
    fontWeight: "700",
    color: semantic.graduated,
    fontVariant: ["tabular-nums"],
  },
});
