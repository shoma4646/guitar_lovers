/**
 * 保存済みフレーズの名前・目標BPM・拍子を直すシート
 *
 * フレーズ行の長押しメニューの「編集」と、進捗タブの卒業一覧から開く。
 * 区間は、変えると過去の記録がどの区間のものか分からなくなるため、表示だけにする。
 */

import { useRef, useState } from "react";
import { AccessibilityInfo, Text, View } from "react-native";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { Button } from "@/shared/components/atoms/Button";
import { TextField } from "@/shared/components/atoms/TextField";
import { colors } from "@/shared/theme";
import { useAnnounceOnChange } from "@/shared/hooks/useAnnounceOnChange";
import { usePracticeStore } from "@/stores/practice";
import { usePhraseAttempts } from "@/features/practice/api/usePhraseAttempts";
import { usePracticePhrases } from "@/features/practice/api/usePracticePhrases";
import { useUpdatePracticePhrase } from "@/features/practice/api/useUpdatePracticePhrase";
import { DUPLICATE_PHRASE_NAME_MESSAGE, findDuplicatePhraseName } from "@/features/practice/lib/phraseName";
import {
  canRaiseTarget,
  initialPhraseEditDraft,
  parsePhraseEditDraft,
  raisedTargetBpm,
  type PhraseEditDraft,
  type PhraseEditPatch,
  type PhraseEditRequest,
} from "@/features/practice/lib/phraseEdit";
import { resolveCurrentBpm, resolveTodayProgress } from "@/features/practice/lib/progression";
import { DEFAULT_BEATS_PER_BAR } from "@/shared/constants/meter";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import { BeatsPerBarPicker } from "./BeatsPerBarPicker";
import { PhraseRangeLabel } from "./PhraseRangeLabel";

type Props = {
  request: PhraseEditRequest;
  onClose: () => void;
};

type FieldError = { field: keyof PhraseEditDraft; message: string };

const NO_ATTEMPTS: PhraseAttempt[] = [];
const NO_PHRASES: PracticePhrase[] = [];

/** 練習中のフレーズを編集したとき、練習中の表示と今日の目標にも反映する */
function applyEditToActivePractice(phraseId: string, patch: PhraseEditPatch, attempts: PhraseAttempt[]) {
  const { activePhrasePractice: active, setActivePhrasePractice, setMetronomeBeatsPerBar } =
    usePracticeStore.getState();
  if (active?.phrase.id !== phraseId) return;
  if (patch.beatsPerBar !== undefined) setMetronomeBeatsPerBar(patch.beatsPerBar);
  const phrase = { ...active.phrase, ...patch };
  setActivePhrasePractice({
    ...active,
    phrase,
    goalBpm:
      patch.targetBpm === undefined
        ? active.goalBpm
        : resolveTodayProgress(phrase, attempts, new Date()).targetBeforeToday,
  });
}

/** 開いている間だけマウントする。入力の初期値はマウント時のrequestから作る */
export function PhraseEditSheet({ request, onClose }: Props) {
  const { data: loadedAttempts } = usePhraseAttempts();
  const allAttempts = loadedAttempts ?? NO_ATTEMPTS;
  // 記録が無いまま検証すると、実際の到達BPM以下の目標を受け付けて即卒業になるため、読み込めるまで保存させない
  const canSave = loadedAttempts !== undefined;
  const allPhrases = usePracticePhrases().data ?? NO_PHRASES;
  const { mutateAsync: updatePhrase } = useUpdatePracticePhrase();

  const { phrase, raisesTarget } = request;
  const attempts = allAttempts.filter((a) => a.phraseId === phrase.id);
  const reachedBpm = resolveCurrentBpm(phrase, attempts);

  const raisedTarget = canSave && canRaiseTarget(reachedBpm, phrase.targetBpm)
    ? String(raisedTargetBpm(phrase.targetBpm, reachedBpm))
    : null;

  const [isSaving, setIsSaving] = useState(false);
  // 再描画でボタンが無効化される前の連打も弾くため、stateとは別に同期的なフラグを持つ
  const isSavingRef = useRef(false);
  const [initialDraft] = useState(() => initialPhraseEditDraft(request, reachedBpm));
  const [draft, setDraft] = useState(initialDraft);
  const initialBeatsPerBar = phrase.beatsPerBar ?? DEFAULT_BEATS_PER_BAR;
  const [beatsPerBar, setBeatsPerBar] = useState(initialBeatsPerBar);
  const [fieldError, setFieldError] = useState<FieldError | null>(null);
  const hasDuplicateName =
    findDuplicatePhraseName(
      draft.name,
      allPhrases.filter((other) => other.id !== phrase.id),
    ) !== undefined;
  useAnnounceOnChange(fieldError?.message ?? null);
  useAnnounceOnChange(hasDuplicateName ? DUPLICATE_PHRASE_NAME_MESSAGE : null);

  const changeField = (field: keyof PhraseEditDraft) => (text: string) => {
    setDraft((prev) => ({ ...prev, [field]: text }));
    setFieldError(null);
  };

  const handleSave = async () => {
    if (!canSave || isSavingRef.current) return;
    const parsed = parsePhraseEditDraft(draft, phrase, reachedBpm);
    if (!parsed.ok) {
      setFieldError({ field: parsed.field, message: parsed.error });
      return;
    }
    const patch: PhraseEditPatch = {
      ...parsed.patch,
      ...(beatsPerBar !== initialBeatsPerBar ? { beatsPerBar } : {}),
    };
    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    isSavingRef.current = true;
    setIsSaving(true);
    try {
      // updatedAtは今日のメニューの並びに使うため、名前を直しただけで順番が変わらないよう更新しない
      await updatePhrase({ id: phrase.id, patch });
      applyEditToActivePractice(phrase.id, patch, attempts);
      AccessibilityInfo.announceForAccessibility("変更を保存しました");
      onClose();
    } catch {
      // 失敗の通知はuseUpdatePracticePhraseが済ませているので、ここでは再度押せる状態に戻すだけ
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const errorFor = (field: keyof PhraseEditDraft) =>
    fieldError?.field === field ? (
      <Text
        testID={`edit-phrase-error-${field}`}
        accessibilityRole="alert"
        style={{ fontSize: 12, color: colors.error }}
      >
        {fieldError.message}
      </Text>
    ) : null;

  return (
    <BottomSheet
      visible
      onClose={onClose}
      title={raisesTarget ? "目標を上げる" : "フレーズを編集"}
      hasUnsavedInput={
        draft.name !== initialDraft.name ||
        draft.targetBpm !== initialDraft.targetBpm ||
        beatsPerBar !== initialBeatsPerBar
      }
    >
      <View style={{ gap: 12, paddingTop: 8, paddingBottom: 8 }}>
        <PhraseRangeLabel pointA={phrase.startSec} pointB={phrase.endSec} />

        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 12, fontWeight: "600", color: colors.onSurfaceVariant }}>名前</Text>
          <TextField
            value={draft.name}
            onChangeText={changeField("name")}
            accessibilityLabel="フレーズ名入力"
            returnKeyType="done"
            onSubmitEditing={() => void handleSave()}
          />
          {errorFor("name")}
          {hasDuplicateName && (
            <Text testID="edit-phrase-duplicate-name" style={{ fontSize: 12, color: colors.onSurfaceVariant }}>
              {DUPLICATE_PHRASE_NAME_MESSAGE}
            </Text>
          )}
        </View>

        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 12, fontWeight: "600", color: colors.onSurfaceVariant }}>目標BPM</Text>
          <TextField
            value={draft.targetBpm}
            onChangeText={changeField("targetBpm")}
            keyboardType="number-pad"
            accessibilityLabel="目標BPM入力"
          />
          {errorFor("targetBpm")}
          <Text testID="edit-phrase-bpm-hint" style={{ fontSize: 12, color: colors.onSurfaceVariant }}>
            {canSave
              ? `今の目標 ${phrase.targetBpm}・到達 ${reachedBpm}`
              : "練習の記録を読み込めていないため、まだ保存できません"}
            {raisedTarget !== null && "（目標を上げて保存すると卒業が外れます）"}
          </Text>
          {raisedTarget !== null && draft.targetBpm !== raisedTarget && (
            <Button
              label={`目標を${raisedTarget}に上げる`}
              variant="tonal"
              size="sm"
              onPress={() => changeField("targetBpm")(raisedTarget)}
            />
          )}
        </View>

        <BeatsPerBarPicker value={beatsPerBar} onChange={setBeatsPerBar} />

        <Button label="保存する" onPress={() => void handleSave()} disabled={isSaving || !canSave} fullWidth />
      </View>
    </BottomSheet>
  );
}
