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
import { parseIntegerInput } from "@/shared/lib/parseIntegerInput";
import { useAnnounceOnChange } from "@/shared/hooks/useAnnounceOnChange";
import {
  defaultPhraseDraft,
  parsePhraseDraft,
  type PhraseDraft,
  type PhraseDraftField,
  type SavePhraseRequest,
} from "@/features/practice/lib/parsePhraseDraft";
import { DUPLICATE_PHRASE_NAME_MESSAGE, findDuplicatePhraseName } from "@/features/practice/lib/phraseName";
import { isValidBpm } from "@/shared/constants/bpm";
import type { BeatsPerBar } from "@/shared/constants/meter";
import type { PracticePhrase } from "@/shared/types/models";
import { BeatsPerBarPicker } from "./BeatsPerBarPicker";
import { TapTempoButton } from "./TapTempoButton";
import { PhraseRangeEditor } from "./PhraseRangeEditor";

export type { SavePhraseRequest };

type Props = {
  visible: boolean;
  onClose: () => void;
  /** シートが閉じ終わった後に呼ぶ */
  onDismissed?: () => void;
  /** シートを開いた時点のBPM初期値（メトロノームの現在BPM） */
  defaultBpm: number;
  /** シートを開いた時点の拍子の初期値（メトロノームの現在の拍子） */
  defaultBeatsPerBar: BeatsPerBar;
  /** 叩いて測った、動画の元のテンポ（BPM。丸めていない）。目標BPMの候補として出す。測っていなければnull */
  originalTempo: number | null;
  /** 今の再生速度で叩いて測ったテンポ（BPM。丸めていない）が出たとき */
  onTapTempo: (bpm: number) => void;
  /** 保存する区間（秒）。A点・B点のどちらかが未設定ならnull */
  range: { pointA: number; pointB: number } | null;
  /** 区間の点をその秒数だけ動かせるか */
  canNudge: (point: "A" | "B", deltaSec: number) => boolean;
  /** 区間の点を前後にずらす */
  onNudge: (point: "A" | "B", deltaSec: number) => void;
  /** 保存済みのフレーズ。同じ名前を付けようとしたときの注意に使う */
  existingPhrases: readonly Pick<PracticePhrase, "name" | "archivedAt">[];
  /** 保存処理。失敗時はrejectする（失敗の通知は呼び出し側が行う） */
  onSave: (input: SavePhraseRequest) => Promise<void>;
};

type FieldError = { field: PhraseDraftField; message: string };

export function SavePhraseSheet({
  visible,
  onClose,
  onDismissed,
  defaultBpm,
  defaultBeatsPerBar,
  originalTempo,
  onTapTempo,
  range,
  canNudge,
  onNudge,
  existingPhrases,
  onSave,
}: Props) {
  const [isSaving, setIsSaving] = useState(false);
  // 再描画でボタンが無効化される前の連打も弾くため、stateとは別に同期的なフラグを持つ
  const isSavingRef = useRef(false);
  const [draft, setDraft] = useState<PhraseDraft>(() => defaultPhraseDraft(defaultBpm));
  const [beatsPerBar, setBeatsPerBar] = useState(defaultBeatsPerBar);
  const [fieldError, setFieldError] = useState<FieldError | null>(null);
  const hasDuplicateName = findDuplicatePhraseName(draft.name, existingPhrases) !== undefined;
  useAnnounceOnChange(visible && fieldError !== null ? fieldError.message : null);
  useAnnounceOnChange(visible && hasDuplicateName ? DUPLICATE_PHRASE_NAME_MESSAGE : null);

  useEffect(() => {
    if (visible) {
      setDraft(defaultPhraseDraft(defaultBpm));
      setBeatsPerBar(defaultBeatsPerBar);
      setFieldError(null);
    }
  }, [visible, defaultBpm, defaultBeatsPerBar]);

  const initialDraft = defaultPhraseDraft(defaultBpm);
  const hasUnsavedInput =
    beatsPerBar !== defaultBeatsPerBar ||
    (Object.keys(initialDraft) as PhraseDraftField[]).some((field) => draft[field] !== initialDraft[field]);

  const suggestedTarget = originalTempo === null ? null : Math.round(originalTempo);
  const currentBpm = parseIntegerInput(draft.currentBpm);
  const canSuggestTarget =
    suggestedTarget !== null &&
    isValidBpm(suggestedTarget) &&
    currentBpm.ok &&
    suggestedTarget > currentBpm.value &&
    draft.targetBpm !== String(suggestedTarget);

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
      await onSave({ ...parsed.value, beatsPerBar });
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
    <BottomSheet
      visible={visible}
      onClose={onClose}
      onDismissed={onDismissed}
      title="フレーズとして保存"
      hasUnsavedInput={hasUnsavedInput}
    >
      <View style={{ gap: 12, paddingTop: 8, paddingBottom: 8 }}>
        {range !== null && (
          <PhraseRangeEditor
            pointA={range.pointA}
            pointB={range.pointB}
            canNudge={(point, deltaSec) => !isSaving && canNudge(point, deltaSec)}
            onNudge={onNudge}
          />
        )}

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
              {DUPLICATE_PHRASE_NAME_MESSAGE}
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

        <View style={{ gap: 4 }}>
          <TapTempoButton onTempo={onTapTempo} describe={(bpm) => `約${Math.round(bpm)} BPM`} />
          {/* 高さを変えない。叩いている途中で伸びるとボタンがずれ、続けて叩いた指が候補に当たる */}
          <View style={{ height: 44, justifyContent: "center" }}>
            {canSuggestTarget ? (
              <Button
                label={`目標を${suggestedTarget}にする（元のテンポ）`}
                accessibilityLabel={`目標BPMを${suggestedTarget}にする。測った動画の元のテンポ`}
                variant="outline"
                size="sm"
                onPress={() => changeField("targetBpm")(String(suggestedTarget))}
                fullWidth
              />
            ) : (
              <Text
                numberOfLines={2}
                maxFontSizeMultiplier={1.3}
                style={{ fontSize: 12, color: colors.onSurfaceVariant, textAlign: "center" }}
              >
                {suggestedTarget === null
                  ? "動画に合わせて叩くと、元のテンポが分かります"
                  : `動画の元のテンポは約${suggestedTarget} BPM`}
              </Text>
            )}
          </View>
        </View>

        <BeatsPerBarPicker value={beatsPerBar} onChange={setBeatsPerBar} />

        <Button label="保存する" onPress={() => void handleSave()} disabled={isSaving} fullWidth />
      </View>
    </BottomSheet>
  );
}
