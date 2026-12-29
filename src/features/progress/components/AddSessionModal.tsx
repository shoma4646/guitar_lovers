import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Alert } from "react-native";
import { randomUUID } from "expo-crypto";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { Button } from "@/shared/components/atoms/Button";
import { Chip } from "@/shared/components/atoms/Chip";
import { TextField } from "@/shared/components/atoms/TextField";
import { colors } from "@/shared/theme/colors";
import { fontSize, fontWeight, spacing } from "@/shared/theme";
import { useAnnounceOnChange } from "@/shared/hooks/useAnnounceOnChange";
import { useRunAfterDismiss } from "@/shared/hooks/useRunAfterDismiss";
import { LONG_SESSION_MINUTES, parseManualMinutes } from "@/features/progress/lib/manualSessionMinutes";
import {
  MANUAL_SESSION_DAYS,
  resolveManualSessionDate,
  type ManualSessionDaysAgo,
} from "@/features/progress/lib/manualSessionDate";
import { formatDateShort } from "@/features/progress/lib/formatters";
import { usePracticeDay } from "@/shared/hooks/usePracticeDay";
import type { PracticeSession } from "@/shared/types/models";

type Props = {
  visible: boolean;
  onClose: () => void;
  /** 保存処理。失敗時はrejectする（失敗の通知は呼び出し側が行う） */
  onSave: (session: PracticeSession) => Promise<void>;
};

const LONG_SESSION_CONFIRM = `練習時間が${LONG_SESSION_MINUTES / 60}時間以上です。記録しますか？`;

/** 練習記録を手動で追加するシート。保存できたらシートを閉じ終わってから完了を知らせる */
export function AddSessionModal({ visible, onClose, onSave }: Props) {
  const [durationMinutes, setDurationMinutes] = useState("");
  const [notes, setNotes] = useState("");
  const [daysAgo, setDaysAgo] = useState<ManualSessionDaysAgo>(0);
  const today = usePracticeDay();
  const [baseDay, setBaseDay] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // 再描画でボタンが無効化される前の連打も弾くため、stateとは別に同期的なフラグを持つ
  const isSavingRef = useRef(false);
  // 入力中に日が変わっても選んだ日がずれないよう、何か入力するまでだけ今日に追従させる
  const isUntouched = durationMinutes === "" && notes === "" && daysAgo === 0;
  useEffect(() => {
    if (isUntouched) setBaseDay(today);
  }, [isUntouched, today]);
  useAnnounceOnChange(visible ? error : null);

  const resetForm = useCallback(() => {
    setDurationMinutes("");
    setNotes("");
    setDaysAgo(0);
    setError(null);
  }, []);

  const { schedule: runAfterDismissed, flush: handleDismissed } = useRunAfterDismiss();
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  const commit = useCallback(
    async (minutes: number) => {
      isSavingRef.current = true;
      setIsSaving(true);
      try {
        await onSave({
          id: randomUUID(),
          ...resolveManualSessionDate(baseDay, daysAgo, new Date()),
          duration: minutes * 60,
          notes: notes.trim() || undefined,
        });
      } catch {
        // 失敗の通知は呼び出し側が済ませているので、入力を残して再度押せる状態に戻すだけ
        return;
      } finally {
        isSavingRef.current = false;
        setIsSaving(false);
      }
      const dayLabel = MANUAL_SESSION_DAYS.find((day) => day.daysAgo === daysAgo)?.label;
      const subject = daysAgo === 0 ? "練習" : `${dayLabel}の練習`;
      const notifySaved = () => Alert.alert("記録完了", `${subject}を記録しました（${minutes}分）`);
      // 保存中に閉じられていたら閉じ終わりの通知はもう来ないため、予約せずすぐ知らせる
      if (visibleRef.current) runAfterDismissed(notifySaved);
      else notifySaved();
      resetForm();
      onClose();
    },
    [baseDay, daysAgo, notes, onSave, onClose, resetForm, runAfterDismissed],
  );

  const handleSave = useCallback(async () => {
    if (isSavingRef.current) return;
    const parsed = parseManualMinutes(durationMinutes);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    if (parsed.needsConfirm) {
      isSavingRef.current = true;
      const release = () => {
        isSavingRef.current = false;
      };
      Alert.alert("確認", LONG_SESSION_CONFIRM, [
        { text: "キャンセル", style: "cancel", onPress: release },
        { text: "記録する", onPress: () => void commit(parsed.minutes) },
      ]);
      return;
    }
    await commit(parsed.minutes);
  }, [commit, durationMinutes]);

  const handleClose = useCallback(() => {
    resetForm();
    onClose();
  }, [onClose, resetForm]);

  const hasUnsavedInput = durationMinutes.trim() !== "" || notes.trim() !== "";

  const selectedDate = formatDateShort(resolveManualSessionDate(baseDay, daysAgo, new Date()).date);

  return (
    <BottomSheet
      visible={visible}
      onClose={handleClose}
      title="練習を記録"
      onDismissed={handleDismissed}
      hasUnsavedInput={hasUnsavedInput}
    >
      <View style={styles.body}>
        <View style={styles.field}>
          <Text style={styles.inputLabel}>{`練習した日（${selectedDate}）`}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={`練習した日 ${selectedDate}`} style={styles.dayChips}>
            {MANUAL_SESSION_DAYS.map((day) => (
              <Chip
                key={day.daysAgo}
                label={day.label}
                selected={daysAgo === day.daysAgo}
                onPress={() => setDaysAgo(day.daysAgo)}
                grow
              />
            ))}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.inputLabel}>練習時間（分）</Text>
          <TextField
            style={styles.input}
            value={durationMinutes}
            onChangeText={(text) => {
              setDurationMinutes(text);
              setError(null);
            }}
            placeholder="30"
            keyboardType="numeric"
            accessibilityLabel="練習時間入力"
          />
          {error !== null && (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {error}
            </Text>
          )}
        </View>

        <View style={styles.field}>
          <Text style={styles.inputLabel}>メモ（任意）</Text>
          <TextField
            style={[styles.input, styles.textarea]}
            value={notes}
            onChangeText={setNotes}
            placeholder="練習した内容など"
            multiline
            numberOfLines={3}
            accessibilityLabel="メモ入力"
          />
        </View>

        <Button
          label="記録する"
          onPress={() => void handleSave()}
          disabled={isSaving}
          size="lg"
          fullWidth
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  field: {
    gap: spacing.xs,
  },
  dayChips: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  inputLabel: {
    color: colors.onSurfaceVariant,
    fontSize: fontSize.bodyXs,
    fontWeight: fontWeight.semibold,
  },
  input: {
    paddingVertical: spacing.md,
    fontSize: fontSize.headingSm,
  },
  textarea: {
    minHeight: 80,
    maxHeight: 160,
    textAlignVertical: "top",
    paddingTop: spacing.md,
  },
  errorText: {
    color: colors.error,
    fontSize: fontSize.bodyXs,
  },
});
