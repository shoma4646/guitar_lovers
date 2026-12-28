/**
 * 今日のフレーズ一覧（今日の1本・卒業済みを除く先頭3件）
 *
 * 今日の練習メニューから「今日の1本」と卒業済みフレーズを除いた残りを一覧表示する。
 * 行タップで練習を再開し、長押しで編集・アーカイブ・削除できる。全件は別シートへ逃がす。
 */

import { View, Text, ActivityIndicator } from "react-native";
import { Card } from "@/shared/components/molecules/Card";
import { Button } from "@/shared/components/atoms/Button";
import { colors, textStyles } from "@/shared/theme";
import { usePracticePhrases } from "@/features/practice/api/usePracticePhrases";
import { usePhraseAttempts } from "@/features/practice/api/usePhraseAttempts";
import { todayMenuCounts } from "@/features/practice/lib/afterResult";
import { pickTodayPick } from "@/features/practice/lib/progression";
import { usePhraseLongPressActions } from "@/features/practice/hooks/usePhraseLongPressActions";
import { useTodayMenu } from "@/features/practice/hooks/useTodayMenu";
import { PhraseMenuRow, needsLeadingIcon } from "./PhraseMenuRow";
import type { PhraseEditRequest } from "@/features/practice/lib/phraseEdit";
import type { PracticePhrase, TodayGoalBpm } from "@/shared/types/models";

/** カード内に表示する行数。それ以上は「すべてのフレーズ」シートへ */
const VISIBLE_COUNT = 3;

type Props = {
  onStartPhrase: (phrase: PracticePhrase, startBpm: TodayGoalBpm) => void;
  onOpenAllPhrases: () => void;
  /** 整理メニューで編集を選んだときに呼ぶ */
  onEditPhrase: (request: PhraseEditRequest) => void;
};

export function TodayPhraseRows({ onStartPhrase, onOpenAllPhrases, onEditPhrase }: Props) {
  const { isLoading: isLoadingPhrases } = usePracticePhrases();
  const { isLoading: isLoadingAttempts } = usePhraseAttempts();
  const handleLongPress = usePhraseLongPressActions(onEditPhrase);
  const menuItems = useTodayMenu();

  if (isLoadingPhrases || isLoadingAttempts) {
    return (
      <Card
        background={colors.surfaceContainerLow}
        style={{ height: 56, alignItems: "center", justifyContent: "center" }}
      >
        <ActivityIndicator color={colors.primary} />
      </Card>
    );
  }

  const todayPick = pickTodayPick(menuItems);

  const allPhrasesButton = (
    <Button
      label={`すべてのフレーズ ${menuItems.length}本`}
      onPress={onOpenAllPhrases}
      variant="ghost"
      size="sm"
      fullWidth
    />
  );

  const allPhrasesOnlyCard = (
    <Card background={colors.surfaceContainerLow} style={{ gap: 8 }}>
      {allPhrasesButton}
    </Card>
  );

  if (!todayPick) {
    // 保存済みフレーズが1件も無ければ、TodayPickCard側の案内で十分なのでここは何も出さない
    if (menuItems.length === 0) return null;
    // 全件卒業済み: 練習すべき行は無いので、全件シートへの導線だけ残す
    return allPhrasesOnlyCard;
  }

  const rest = menuItems.filter(
    (entry) => entry !== todayPick && entry.priority !== "graduated",
  );
  if (rest.length === 0) {
    // 今日の1本のほかは卒業済みだけ: 行は無いが、卒業したフレーズの一覧と整理への導線は残す
    return menuItems.length >= 2 ? allPhrasesOnlyCard : null;
  }

  const rows = rest.map((entry) => ({
    entry,
    currentBpm: entry.resolvedCurrentBpm,
    status: entry.today,
  }));
  const counts = todayMenuCounts(menuItems);
  const visibleRows = rows.slice(0, VISIBLE_COUNT);
  const hasVisibleLeadingIcon = visibleRows.some((row) => needsLeadingIcon(row.entry));

  return (
    <Card background={colors.surfaceContainerLow} style={{ gap: 8 }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          columnGap: 8,
          rowGap: 2,
        }}
      >
        <View
          testID="today-phrases-heading"
          accessible
          accessibilityRole="header"
          style={{ flexShrink: 1, flexDirection: "row", flexWrap: "wrap", columnGap: 4 }}
        >
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.onSurface }}>今日のフレーズ</Text>
          <Text style={{ fontSize: 13, color: colors.onSurfaceVariant }}>
            {counts.total}本中{counts.completed}本完了
          </Text>
        </View>
        <Text style={{ flexShrink: 0, ...textStyles.labelXs, color: colors.onSurfaceVariant }}>長押しで整理</Text>
      </View>

      <View>
        {visibleRows.map(({ entry, currentBpm, status }, index) => (
          <PhraseMenuRow
            key={entry.phrase.id}
            entry={entry}
            currentBpm={currentBpm}
            isFirst={index === 0}
            reserveLeadingSlot={hasVisibleLeadingIcon}
            onPress={() => onStartPhrase(entry.phrase, status.targetBeforeToday)}
            onLongPress={() => handleLongPress(entry.phrase)}
            onOrganize={(action) => handleLongPress(entry.phrase, action)}
          />
        ))}
      </View>

      {allPhrasesButton}
    </Card>
  );
}
