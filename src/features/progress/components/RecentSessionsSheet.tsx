/**
 * 最近の記録シート
 *
 * 練習セッションの全件表示・手動追加・削除（既存SessionRowの長押し）をこのシートへ集約する。
 * 画面本体のFABは廃止し、導線をここへ一本化した。
 */

import { ScrollView, Text, StyleSheet } from "react-native";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { Button } from "@/shared/components/atoms/Button";
import { Card } from "@/shared/components/molecules/Card";
import { colors, spacing } from "@/shared/theme";
import type { PracticeSession } from "@/shared/types/models";
import { SessionRow } from "@/features/progress/components/SessionRow";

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
            <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
              {sessions.map((session, index) => (
                <SessionRow
                  key={session.id}
                  session={session}
                  onDelete={onDelete}
                  isFirst={index === 0}
                />
              ))}
            </ScrollView>
          </Card>
        </>
      )}
    </BottomSheet>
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
    fontSize: 11,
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
