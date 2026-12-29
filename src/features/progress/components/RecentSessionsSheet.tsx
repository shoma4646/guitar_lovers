/**
 * 最近の記録シート
 *
 * 練習セッション（タイマー・手動）とフレーズの練習結果を、新しい順に1つの一覧で出す。
 * 手動追加と、セッションの削除（SessionRowの長押し）もここで行う。練習結果はここからは消せない。
 * 画面本体のFABは廃止し、導線をここへ一本化した。
 */

import { useCallback, useMemo, useState } from "react";
import { FlatList, Text, StyleSheet, type ListRenderItem } from "react-native";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { Button } from "@/shared/components/atoms/Button";
import { Card } from "@/shared/components/molecules/Card";
import { usePracticeDay } from "@/shared/hooks/usePracticeDay";
import { colors, spacing, textStyles } from "@/shared/theme";
import type { PhraseAttempt, PracticePhrase, PracticeSession } from "@/shared/types/models";
import { AttemptRow } from "@/features/progress/components/AttemptRow";
import { SessionRow } from "@/features/progress/components/SessionRow";
import { mergeRecentRecords, type RecentRecord } from "@/features/progress/lib/recentRecords";

/** 最初に描く行数。高さ56ptの行で、大きい端末でも開いた直後に一覧の見える範囲が埋まる数にする */
const INITIAL_ROW_COUNT = 14;

type Props = {
  visible: boolean;
  onClose: () => void;
  sessions: PracticeSession[];
  attempts: PhraseAttempt[];
  phrases: PracticePhrase[];
  onDelete: (id: string) => void;
  onAddPress: () => void;
  /** シートが閉じ終わった後に呼ぶ */
  onDismissed?: () => void;
};

export function RecentSessionsSheet({
  visible,
  onClose,
  sessions,
  attempts,
  phrases,
  onDelete,
  onAddPress,
  onDismissed,
}: Props) {
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      scrollable={false}
      title={`最近の記録（${sessions.length + attempts.length}件）`}
      onDismissed={onDismissed}
    >
      <Button
        label="記録を手動で追加"
        variant="tonal"
        onPress={onAddPress}
        fullWidth
        style={styles.addButton}
      />
      {sessions.length + attempts.length === 0 ? (
        <Text style={styles.empty}>練習記録がありません</Text>
      ) : (
        <>
          {sessions.length > 0 ? <Text style={styles.deleteHint}>タイマーと手動の記録は長押しで削除</Text> : null}
          <Card elevation="low" padding={spacing.md} style={styles.listCard}>
            <RecordList sessions={sessions} attempts={attempts} phrases={phrases} onDelete={onDelete} />
          </Card>
        </>
      )}
    </BottomSheet>
  );
}

function recordKey(record: RecentRecord): string {
  return record.key;
}

/** 記録の一覧。画面に入る分と前後の行だけを描く。シートを閉じると開いたメモは1行表示に戻る */
function RecordList({
  sessions,
  attempts,
  phrases,
  onDelete,
}: Pick<Props, "sessions" | "attempts" | "phrases" | "onDelete">) {
  const today = usePracticeDay();
  const records = useMemo(() => mergeRecentRecords(sessions, attempts, phrases), [sessions, attempts, phrases]);
  // 画面外へ出た行は破棄されるため、行の中に持つと戻ったときにメモが閉じてしまう
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set());

  const toggleNotes = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const renderItem = useCallback<ListRenderItem<RecentRecord>>(
    ({ item, index }) =>
      item.kind === "attempt" ? (
        <AttemptRow attempt={item.attempt} phraseName={item.phraseName} isFirst={index === 0} today={today} />
      ) : (
        <SessionRow
          session={item.session}
          onDelete={onDelete}
          isFirst={index === 0}
          today={today}
          notesExpanded={expandedIds.has(item.session.id)}
          onToggleNotes={toggleNotes}
        />
      ),
    [onDelete, today, expandedIds, toggleNotes],
  );

  return (
    <FlatList
      data={records}
      renderItem={renderItem}
      keyExtractor={recordKey}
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
