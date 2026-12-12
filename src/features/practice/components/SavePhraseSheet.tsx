/**
 * 区間をフレーズとして保存するシート
 *
 * PracticeControlPanelの「この区間を新しいフレーズにする」から開く。
 * 保存されたフレーズは今日の練習メニュー（TodayPickCard / TodayPhraseRows）に反復練習対象として現れる。
 */

import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { Button } from "@/shared/components/atoms/Button";
import { TextField } from "@/shared/components/atoms/TextField";
import { colors } from "@/shared/theme";
import { useAnnounceOnChange } from "@/shared/hooks/useAnnounceOnChange";
import {
  defaultPhraseDraft,
  parsePhraseDraft,
  type PhraseDraft,
  type PhraseDraftField,
  type SavePhraseInput,
} from "@/features/practice/lib/parsePhraseDraft";
import { formatDuration, formatSpokenDuration, shouldShowHours } from "@/features/practice/lib/formatters";
import { findDuplicatePhraseName } from "@/features/practice/lib/phraseName";
import type { PracticePhrase } from "@/shared/types/models";

export type { SavePhraseInput };

type Props = {
  visible: boolean;
  onClose: () => void;
  /** シートを開いた時点のBPM初期値（メトロノームの現在BPM） */
  defaultBpm: number;
  /** 保存する区間（秒）。A点・B点のどちらかが未設定ならnull */
  range: { pointA: number; pointB: number } | null;
  /** 保存済みのフレーズ。同じ名前を付けようとしたときの注意に使う */
  existingPhrases: readonly Pick<PracticePhrase, "name" | "archivedAt">[];
  /** 保存処理。失敗時はrejectする（失敗の通知は呼び出し側が行う） */
  onSave: (input: SavePhraseInput) => Promise<void>;
};

type FieldError = { field: PhraseDraftField; message: string };

const DUPLICATE_NAME_MESSAGE = "同じ名前のフレーズがあります（区別しやすい名前がおすすめです）";

export function SavePhraseSheet({ visible, onClose, defaultBpm, range, existingPhrases, onSave }: Props) {
  const [isSaving, setIsSaving] = useState(false);
  // 再描画でボタンが無効化される前の連打も弾くため、stateとは別に同期的なフラグを持つ
  const isSavingRef = useRef(false);
  const [draft, setDraft] = useState<PhraseDraft>(() => defaultPhraseDraft(defaultBpm));
  const [fieldError, setFieldError] = useState<FieldError | null>(null);
  const hasDuplicateName = findDuplicatePhraseName(draft.name, existingPhrases) !== undefined;
  useAnnounceOnChange(visible && fieldError !== null ? fieldError.message : null);
  useAnnounceOnChange(visible && hasDuplicateName ? DUPLICATE_NAME_MESSAGE : null);

  useEffect(() => {
    if (visible) {
      setDraft(defaultPhraseDraft(defaultBpm));
      setFieldError(null);
    }
  }, [visible, defaultBpm]);

  const initialDraft = defaultPhraseDraft(defaultBpm);
  const hasUnsavedInput = (Object.keys(initialDraft) as PhraseDraftField[]).some(
    (field) => draft[field] !== initialDraft[field],
  );

  const changeField = (field: PhraseDraftField) => (text: string) => {
    setDraft((prev) => ({ ...prev, [field]: text }));
    setFieldError(null);
  };

  const handleSave = async () => {
    if (isSavingRef.current) return;
    const parsed = parsePhraseDraft(draft);
    if (!parsed.ok) {
      setFieldError({ field: parsed.field, message: parsed.error });
      return;
    }
    isSavingRef.current = true;
    setIsSaving(true);
    try {
      await onSave(parsed.value);
    } catch {
      // 失敗の通知は呼び出し側が済ませているので、ここでは再度押せる状態に戻すだけ
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const errorFor = (field: PhraseDraftField) =>
    fieldError?.field === field ? (
      <Text
        testID={`save-phrase-error-${field}`}
        accessibilityRole="alert"
        style={{ fontSize: 12, color: colors.error }}
      >
        {fieldError.message}
      </Text>
    ) : null;

  return (
    <BottomSheet visible={visible} onClose={onClose} title="フレーズとして保存" hasUnsavedInput={hasUnsavedInput}>
      <View style={{ gap: 12, paddingTop: 8, paddingBottom: 8 }}>
        {range !== null && <RangeLabel pointA={range.pointA} pointB={range.pointB} />}

        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 12, fontWeight: "600", color: colors.onSurfaceVariant }}>名前</Text>
          <TextField
            value={draft.name}
            onChangeText={changeField("name")}
            placeholder="例: 速弾きフレーズ1"
            accessibilityLabel="フレーズ名入力"
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => void handleSave()}
          />
          {errorFor("name")}
          {hasDuplicateName && (
            <Text testID="save-phrase-duplicate-name" style={{ fontSize: 12, color: colors.onSurfaceVariant }}>
              {DUPLICATE_NAME_MESSAGE}
            </Text>
          )}
        </View>

        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: colors.onSurfaceVariant }}>現在BPM</Text>
            <TextField
              value={draft.currentBpm}
              onChangeText={changeField("currentBpm")}
              keyboardType="number-pad"
              accessibilityLabel="現在BPM入力"
            />
            {errorFor("currentBpm")}
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: colors.onSurfaceVariant }}>目標BPM</Text>
            <TextField
              value={draft.targetBpm}
              onChangeText={changeField("targetBpm")}
              keyboardType="number-pad"
              accessibilityLabel="目標BPM入力"
            />
            {errorFor("targetBpm")}
          </View>
        </View>

        <Button label="保存する" onPress={() => void handleSave()} disabled={isSaving} fullWidth />
      </View>
    </BottomSheet>
  );
}

function RangeLabel({ pointA, pointB }: { pointA: number; pointB: number }) {
  const withHours = shouldShowHours(pointA, pointB);
  return (
    <Text
      testID="save-phrase-range"
      accessibilityLabel={`区間 ${formatSpokenDuration(pointA)}から${formatSpokenDuration(pointB)}`}
      style={{ fontSize: 13, color: colors.onSurfaceVariant, fontVariant: ["tabular-nums"] }}
    >
      区間 {formatDuration(pointA, { withHours })}〜{formatDuration(pointB, { withHours })}
    </Text>
  );
}
