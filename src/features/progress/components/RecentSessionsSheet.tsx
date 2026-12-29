/**
 * 最近の記録シート
 *
 * 練習セッションの全件表示・手動追加・削除（既存SessionRowの長押し）をこのシートへ集約する。
 * 画面本体のFABは廃止し、導線をここへ一本化した。
 */

import { useCallback, useMemo, useState } from "react";
import { FlatList, Text, StyleSheet, type ListRenderItem } from "react-native";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { Button } from "@/shared/components/atoms/Button";
import { Card } from "@/shared/components/molecules/Card";
import { usePracticeDay } from "@/shared/hooks/usePracticeDay";
import { colors, spacing, textStyles } from "@/shared/theme";
import type { PracticeSession } from "@/shared/types/models";
import { SessionRow } from "@/features/progress/components/SessionRow";

/** 最初に描く行数。高さ56ptの行で、大きい端末でも開いた直後に一覧の見える範囲が埋まる数にする */
const INITIAL_ROW_COUNT = 14;

type Props = {
  visible: boolean;
  onClose: () => void;
  sessions: PracticeSession[];
  onDelete: (id: string) => void;
  onAddPress: () => void;
  /** シートが閉じ終わった後に呼ぶ */
  onDismissed?: () => void;
};

export function RecentSessionsSheet({
  visible,
  onClose,
  sessions,
  onDelete,
  onAddPress,
  onDismissed,
}: Props) {
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      scrollable={false}
      title={`最近の記録（${sessions.length}件）`}
      onDismissed={onDismissed}
    >
      <Button
        label="記録を手動で追加"
        variant="tonal"
        onPress={onAddPress}
        fullWidth
        style={styles.addButton}
      />
      {sessions.length === 0 ? (
        <Text style={styles.empty}>練習記録がありません</Text>
      ) : (
        <>
          <Text style={styles.deleteHint}>長押しで削除</Text>
          <Card elevation="low" padding={spacing.md} style={styles.listCard}>
            <SessionList sessions={sessions} onDelete={onDelete} />
          </Card>
        </>
      )}
    </BottomSheet>
  );
}

function sessionKey(session: PracticeSession): string {
  return session.id;
}

/** 記録の一覧。画面に入る分と前後の行だけを描く。シートを閉じると開いたメモは1行表示に戻る */
function SessionList({ sessions, onDelete }: Pick<Props, "sessions" | "onDelete">) {
  const today = usePracticeDay();
  // 過去の日付で後から足した記録は保存順では先頭に来るため、日時の新しい順に並べる
  const sorted = useMemo(
    () => [...sessions].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
    [sessions],
  );
  // 画面外へ出た行は破棄されるため、行の中に持つと戻ったときにメモが閉じてしまう
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set());

  const toggleNotes = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const renderItem = useCallback<ListRenderItem<PracticeSession>>(
    ({ item, index }) => (
      <SessionRow
        session={item}
        onDelete={onDelete}
        isFirst={index === 0}
        today={today}
        notesExpanded={expandedIds.has(item.id)}
        onToggleNotes={toggleNotes}
      />
    ),
    [onDelete, today, expandedIds, toggleNotes],
  );

  return (
    <FlatList
      data={sorted}
      renderItem={renderItem}
      keyExtractor={sessionKey}
      initialNumToRender={INITIAL_ROW_COUNT}
      style={styles.scroll}
      showsVerticalScrollIndicator={false}
    />
  );
}

const styles = StyleSheet.create({
  addButton: {
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  empty: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
    paddingVertical: 24,
  },
  deleteHint: {
    alignSelf: "flex-end",
    ...textStyles.labelXs,
    color: colors.onSurfaceVariant,
    marginBottom: spacing.sm,
  },
  listCard: {
    flexShrink: 1,
    paddingVertical: spacing.xs,
  },
  scroll: {
    flexShrink: 1,
  },
});
