/**
 * セッション一覧の行（1枚のカードの中に区切り線で並べる）
 *
 * - 左: タイトル（日付）+ サブ（notes or 種別）
 * - 右: 練習時間 +「今日」「昨日」（それ以外の日は見出しの日付と重なるため出さない）
 * - メモのある行はタップでメモの全文表示と1行表示を切り替える
 * - 長押し、またはスクリーンリーダーの「削除」アクションで削除確認ダイアログ
 */

import { useCallback, useState } from "react";
import {
  View,
  Text,
  Pressable,
  Alert,
  StyleSheet,
  type AccessibilityActionEvent,
} from "react-native";
import { colors, spacing } from "@/shared/theme";
import type { PracticeSession } from "@/shared/types/models";
import {
  formatDateShort,
  formatDurationLong,
} from "@/features/progress/lib/formatters";
import { formatRelativeDay } from "@/features/progress/lib/relativeDay";

const DELETE_ACTION = "delete";
const DELETE_HINT = "長押し、または操作メニューで削除";

function buildAccessibilityHint(hasNotes: boolean, expanded: boolean): string {
  if (!hasNotes) return DELETE_HINT;
  return `${expanded ? "タップでメモを1行に戻す" : "タップでメモを全文表示"}。${DELETE_HINT}`;
}

function buildAccessibilityLabel(
  session: PracticeSession,
  namedDay: string | null,
): string {
  const date = new Date(session.date);
  const dateLabel = `${date.getMonth() + 1}月${date.getDate()}日`;
  return [
    namedDay ? `${dateLabel}（${namedDay}）` : dateLabel,
    `練習${formatDurationLong(session.duration)}`,
    session.notes ? `メモ ${session.notes}` : null,
  ]
    .filter(Boolean)
    .join("、");
}

type Props = {
  session: PracticeSession;
  onDelete: (id: string) => void;
  /** 一覧の先頭行か。先頭以外は上に区切り線を引く */
  isFirst: boolean;
};

export function SessionRow({ session, onDelete, isFirst }: Props) {
  const dateShort = formatDateShort(session.date);
  const relativeDay = formatRelativeDay(session.date, new Date());
  const namedDay = relativeDay === dateShort ? null : relativeDay;
  const hasNotes = Boolean(session.notes);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const toggleNotes = useCallback(() => setNotesExpanded((expanded) => !expanded), []);

  const confirmDelete = useCallback(() => {
    Alert.alert("削除確認", "この練習記録を削除しますか？", [
      { text: "キャンセル", style: "cancel" },
      {
        text: "削除",
        style: "destructive",
        onPress: () => onDelete(session.id),
      },
    ]);
  }, [session.id, onDelete]);

  const handleAccessibilityAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName === DELETE_ACTION) confirmDelete();
    },
    [confirmDelete],
  );

  return (
    <Pressable
      onPress={hasNotes ? toggleNotes : undefined}
      onLongPress={confirmDelete}
      delayLongPress={500}
      className="active:opacity-80"
      style={[styles.row, isFirst ? null : styles.divided]}
      accessible
      accessibilityRole={hasNotes ? "button" : undefined}
      accessibilityState={hasNotes ? { expanded: notesExpanded } : undefined}
      accessibilityLabel={buildAccessibilityLabel(session, namedDay)}
      accessibilityHint={buildAccessibilityHint(hasNotes, notesExpanded)}
      accessibilityActions={[{ name: DELETE_ACTION, label: "削除" }]}
      onAccessibilityAction={handleAccessibilityAction}
    >
      <View style={styles.info}>
        <Text
          className="text-body-lg"
          style={{ color: colors.onSurface, fontWeight: "700" }}
          numberOfLines={1}
        >
          {dateShort}
        </Text>
        {session.notes && notesExpanded ? (
          <Text
            className="text-caption"
            style={{ color: colors.onSurfaceVariant, fontWeight: "600", marginTop: 2 }}
          >
            {session.notes}
          </Text>
        ) : session.notes ? (
          <Text
            className="text-label-sm"
            style={{ color: colors.onSurfaceVariant, fontWeight: "600", marginTop: 2 }}
            numberOfLines={1}
          >
            {session.notes}
          </Text>
        ) : (
          <Text
            className="text-label-sm"
            style={{ color: colors.onSurfaceVariant, fontWeight: "600", marginTop: 2 }}
            numberOfLines={1}
          >
            練習
          </Text>
        )}
      </View>
      <View testID="session-row-right-col" style={styles.rightCol}>
        <Text
          className="text-body-md"
          style={{
            color: colors.onSurface,
            fontWeight: "700",
            fontVariant: ["tabular-nums"],
          }}
        >
          {formatDurationLong(session.duration)}
        </Text>
        {namedDay ? (
          <Text
            className="text-label-sm"
            style={{ color: colors.onSurfaceVariant, fontWeight: "600", marginTop: 2 }}
            numberOfLines={1}
          >
            {namedDay}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

// 練習時間の1行目を日付の1行目と縦中央でそろえるため、text-body-lg と text-body-md の行の高さを使う
const DATE_LINE_HEIGHT = 27;
const DURATION_LINE_HEIGHT = 24;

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
    paddingTop: (DATE_LINE_HEIGHT - DURATION_LINE_HEIGHT) / 2,
  },
});
