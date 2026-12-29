/**
 * フレーズ練習結果の記録シート
 *
 * 「今日の練習メニュー」からフレーズ練習を終了したときに表示する。
 * ○（弾けた）/ △（あやしい）/ ×（弾けなかった）と、練習していたBPM・回数を記録する。
 * 卒業になる記録を保存したあとは、同じシートの中身を卒業の知らせに切り替える。
 */

import { RESULT_LABELS } from "@/features/practice/lib/resultText";
import { useState } from "react";
import {
  AccessibilityInfo,
  Pressable,
  Text,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
} from "react-native";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { Button } from "@/shared/components/atoms/Button";
import { Icon } from "@/shared/components/atoms/Icon";
import { ProgressBar } from "@/shared/components/atoms/ProgressBar";
import { Toggle } from "@/shared/components/atoms/Toggle";
import { colors, radius, textStyles } from "@/shared/theme";
import { semantic } from "@/shared/theme/semantic";
import { NUMERIC_MAX_FONT_SIZE_MULTIPLIER } from "@/shared/constants/layout";
import { formatDuration, formatSpokenDuration } from "@/features/practice/lib/formatters";
import { previewNextTargetBpm, willGraduate } from "@/features/practice/lib/progression";
import { GraduationActions, GraduationSummary, type Graduation } from "./GraduationNotice";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import type { PhraseProgressSummary } from "@/features/progress/lib/phraseProgress";

type Result = PhraseAttempt["result"];
type SubmitAction = "next" | "finish";

const RESULT_OPTIONS: { key: Result; label: string; icon: "circle" | "change_history" | "close" }[] = [
  { key: "ok", label: RESULT_LABELS.ok, icon: "circle" },
  { key: "partial", label: RESULT_LABELS.partial, icon: "change_history" },
  { key: "ng", label: RESULT_LABELS.ng, icon: "close" },
];

const REBASE_LABEL = "次回からこのBPMを基準にする";

type Props = {
  visible: boolean;
  phrase: PracticePhrase | null;
  /** 記録するBPM（練習中パネルのメトロノームBPMをそのまま使うため、このシートでは編集不可） */
  bpm: number;
  /** 開始BPM・前回到達BPM・目標BPMのサマリ（今回の記録を含まない既存データから算出） */
  progress: PhraseProgressSummary | null;
  /** このフレーズの保存済みの練習結果（今回の記録を含まない） */
  attempts: PhraseAttempt[];
  /** このフレーズの練習を開始してからの経過時間（秒） */
  /** 練習した秒数。nullなら出さない */
  phraseElapsedSeconds: number | null;
  completedReps: number;
  /** 目安の回数。開いたときにこの回数以上弾けていれば「弾けた」を選んでおく */
  targetReps: number;
  /** 回数を delta だけ増減し、変更後の回数を返す */
  onChangeCompletedReps: (delta: number) => number;
  /** 「記録して次の1本へ」で進む先があるか。無ければ「記録して今日は終わる」だけを主ボタンで出す */
  hasNextPhrase: boolean;
  /** 記録の送信中は両ボタンを無効化し、二度押しでの重複記録を防ぐ */
  isSubmitting: boolean;
  /** 卒業の知らせ。渡している間は、記録の入力の代わりに出す */
  graduation: Graduation | null;
  onClose: () => void;
  onSubmit: (input: { result: Result; rebased: boolean }, action: SubmitAction) => void;
};

export function PhraseResultSheet({
  visible,
  phrase,
  bpm,
  progress,
  attempts,
  phraseElapsedSeconds,
  completedReps,
  targetReps,
  onChangeCompletedReps,
  hasNextPhrase,
  isSubmitting,
  graduation,
  onClose,
  onSubmit,
}: Props) {
  const [result, setResult] = useState<Result | null>(null);
  const [wantsRebase, setWantsRebase] = useState(false);
  const [hasChosenResult, setHasChosenResult] = useState(false);
  const [trackWidth, setTrackWidth] = useState(0);

  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setResult(completedReps >= targetReps ? "ok" : null);
      setWantsRebase(false);
      setHasChosenResult(false);
    }
  }

  if (graduation) {
    return (
      <BottomSheet
        visible={graduation.visible}
        onClose={graduation.onClose}
        onDismissed={graduation.onDismissed}
        title="卒業しました"
        footer={<GraduationActions graduation={graduation} />}
      >
        <GraduationSummary graduation={graduation} />
      </BottomSheet>
    );
  }

  if (!phrase) return null;

  const canRebase =
    result === "ok" && progress !== null && progress.graduatedAt === undefined && bpm < progress.currentBpm;
  const rebased = canRebase && wantsRebase;
  const nextTargetBpm =
    result !== null ? previewNextTargetBpm(phrase, attempts, { bpm, result, rebased }, new Date()) : null;
  const graduates = result !== null && progress !== null && willGraduate(phrase, attempts, { bpm, result });
  const submit = (action: SubmitAction) => {
    if (result !== null) onSubmit({ result, rebased }, action);
  };

  const diffFromPrevious = progress ? bpm - progress.currentBpm : 0;
  const bpmToGraduate = progress ? Math.max(0, progress.targetBpm - bpm) : 0;
  const todayRatio = progress ? ratioOnBar(bpm, progress) : 0;
  const previousRatio = progress ? ratioOnBar(progress.currentBpm, progress) : 0;
  const summaryLabel = [
    `${bpm} BPMで${completedReps}回`,
    ...(phraseElapsedSeconds !== null ? [`練習時間${formatSpokenDuration(phraseElapsedSeconds)}`] : []),
    ...(progress ? [spokenDiffFromPrevious(diffFromPrevious), `卒業まであと${bpmToGraduate} BPM`] : []),
  ].join("、");
  const changeRepsFromButton = (delta: number) => {
    AccessibilityInfo.announceForAccessibility(`${onChangeCompletedReps(delta)}回`);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={phrase.name}
      hasTouchedInput={hasChosenResult || wantsRebase}
      footer={
        <View style={{ gap: 8, paddingTop: 8 }}>
          {hasNextPhrase && (
            <Button
              label="記録して次の1本へ"
              onPress={() => submit("next")}
              variant="primary"
              disabled={isSubmitting || result === null}
              fullWidth
            />
          )}
          <Button
            label="記録して今日は終わる"
            onPress={() => submit("finish")}
            variant={hasNextPhrase ? "outline" : "primary"}
            disabled={isSubmitting || result === null}
            fullWidth
          />
        </View>
      }
    >
      <View style={{ gap: 14, paddingTop: 4, paddingBottom: 8 }}>
        <View testID="phrase-result-summary" style={{ gap: 4 }} accessible accessibilityLabel={summaryLabel}>
          <Text style={{ fontSize: 20, fontWeight: "800", color: colors.onSurface, fontVariant: ["tabular-nums"] }}>
            {bpm} BPM × {completedReps}回
          </Text>
          <View
            testID="phrase-result-summary-details"
            style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2 }}
          >
            {phraseElapsedSeconds !== null && (
              <Text
                numberOfLines={1}
                style={{ fontSize: 13, color: colors.onSurfaceVariant }}
                accessibilityLabel={`練習時間 ${formatSpokenDuration(phraseElapsedSeconds)}`}
              >
                練習時間 {formatDuration(phraseElapsedSeconds)}
              </Text>
            )}
            {progress && (
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 13,
                  fontWeight: "700",
                  color: diffFromPrevious > 0 ? semantic.progressFill : colors.onSurfaceVariant,
                }}
              >
                {diffFromPrevious > 0 ? `+${diffFromPrevious}` : diffFromPrevious} BPM
              </Text>
            )}
            {progress && (
              <Text numberOfLines={1} style={{ fontSize: 13, color: colors.onSurfaceVariant }}>
                卒業まであと{bpmToGraduate}
              </Text>
            )}
          </View>
        </View>

        {progress && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text
              style={{ ...textStyles.labelXs, color: colors.onSurfaceVariant }}
              numberOfLines={1}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
            >
              開始 {progress.startBpm}
            </Text>
            <View
              testID="phrase-result-progress-track"
              style={{ flex: 1 }}
              onLayout={(e: LayoutChangeEvent) => setTrackWidth(e.nativeEvent.layout.width)}
            >
              <BarMarker
                testIDPrefix="phrase-result-today"
                label={`今日 ${bpm}`}
                ratio={todayRatio}
                trackWidth={trackWidth}
                placement="above"
                color={colors.primary}
                emphasized
              />
              <ProgressBar
                ratio={todayRatio}
                accessibilityLabel={`開始${progress.startBpm}、前回${progress.currentBpm}、今日${bpm}、卒業${progress.targetBpm} BPM`}
              />
              <BarMarker
                testIDPrefix="phrase-result-previous"
                label={`前回 ${progress.currentBpm}`}
                ratio={previousRatio}
                trackWidth={trackWidth}
                placement="below"
                color={colors.onSurfaceVariant}
              />
            </View>
            <Text
              style={{ ...textStyles.labelXs, color: colors.onSurfaceVariant }}
              numberOfLines={1}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
            >
              卒業 {progress.targetBpm}
            </Text>
          </View>
        )}

        <View
          style={{ flexDirection: "row", gap: 8 }}
          accessibilityRole="radiogroup"
          accessibilityLabel="練習の結果"
        >
          {RESULT_OPTIONS.map((opt) => {
            const active = result === opt.key;
            return (
              <Pressable
                key={opt.key}
                onPress={() => {
                  setResult(opt.key);
                  setHasChosenResult(true);
                }}
                className="flex-1 items-center active:opacity-90"
                style={{
                  paddingVertical: 14,
                  borderRadius: radius.md,
                  gap: 4,
                  backgroundColor: active ? colors.primary : colors.surfaceContainer,
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
              >
                <Icon name={opt.icon} size={18} color={active ? colors.onPrimary : colors.onSurfaceVariant} />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  maxFontSizeMultiplier={1.3}
                  style={{
                    fontSize: 12,
                    fontWeight: "700",
                    color: active ? colors.onPrimary : colors.onSurfaceVariant,
                  }}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Stepper
          label="回数"
          value={completedReps}
          spokenValue={`${completedReps}回`}
          onDecrement={() => onChangeCompletedReps(-1)}
          onIncrement={() => onChangeCompletedReps(1)}
          onPressDecrement={() => changeRepsFromButton(-1)}
          onPressIncrement={() => changeRepsFromButton(1)}
          decrementDisabled={completedReps === 0}
        />

        {canRebase && (
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 }}>
            <Text
              style={{ flex: 1, fontSize: 13, fontWeight: "600", color: colors.onSurfaceVariant }}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
            >
              {REBASE_LABEL}
            </Text>
            <Toggle value={wantsRebase} onValueChange={setWantsRebase} accessibilityLabel={REBASE_LABEL} />
          </View>
        )}

        {graduates && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name="trophy" size={18} color={semantic.graduated} />
            <Text style={{ fontSize: 14, fontWeight: "700", color: semantic.graduated }}>この記録で卒業</Text>
          </View>
        )}

        <View
          testID="phrase-result-next-target-row"
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
          accessible
          accessibilityLabel={
            nextTargetBpm !== null ? `次回の目標（自動）${nextTargetBpm} BPM` : "次回の目標（自動）は、結果を選ぶと表示"
          }
        >
          <Text style={{ fontSize: 13, fontWeight: "600", color: colors.onSurfaceVariant }}>
            次回の目標（自動）
          </Text>
          <Text
            testID="phrase-result-next-target"
            style={
              nextTargetBpm !== null
                ? { fontSize: 16, fontWeight: "800", color: colors.onSurface, fontVariant: ["tabular-nums"] }
                : { fontSize: 13, color: colors.onSurfaceVariant }
            }
          >
            {nextTargetBpm !== null ? `${nextTargetBpm} BPM` : "結果を選ぶと表示"}
          </Text>
        </View>
      </View>
    </BottomSheet>
  );
}

function spokenDiffFromPrevious(diff: number): string {
  if (diff === 0) return "前回と同じ";
  return diff > 0 ? `前回より${diff} BPM上` : `前回より${-diff} BPM下`;
}

/** BPMを開始BPM〜卒業BPMのバー上の位置（0〜1）に変換する。開始と卒業が同じなら卒業以上で1、未満で0 */
function ratioOnBar(value: number, progress: PhraseProgressSummary): number {
  const span = progress.targetBpm - progress.startBpm;
  if (span <= 0) return value >= progress.targetBpm ? 1 : 0;
  return Math.max(0, Math.min(1, (value - progress.startBpm) / span));
}

const MARKER_TICK_WIDTH = 2;
const MARKER_TICK_HEIGHT = 4;

type BarMarkerProps = {
  testIDPrefix: string;
  label: string;
  /** バー上の位置（0〜1） */
  ratio: number;
  trackWidth: number;
  placement: "above" | "below";
  color: string;
  emphasized?: boolean;
};

/** 進捗バーの上か下に、値の位置を指す目盛りとラベルを置く。ラベルはバーの中央より左なら右へ、右なら左へ伸ばす */
function BarMarker({ testIDPrefix, label, ratio, trackWidth, placement, color, emphasized = false }: BarMarkerProps) {
  const paddingStyle =
    placement === "above" ? { paddingBottom: MARKER_TICK_HEIGHT } : { paddingTop: MARKER_TICK_HEIGHT };
  const textStyle = { ...textStyles.labelXs, ...(emphasized && { fontWeight: "700" as const }), color };

  // 幅が分かる前も同じ高さを確保し、測り終えた瞬間にシートの中身が下にずれないようにする
  if (trackWidth <= 0) {
    return (
      <View style={paddingStyle} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Text numberOfLines={1} maxFontSizeMultiplier={NUMERIC_MAX_FONT_SIZE_MULTIPLIER} style={[textStyle, { opacity: 0 }]}>
          {label}
        </Text>
      </View>
    );
  }

  const x = ratio * trackWidth;
  const tickLeft = Math.max(0, Math.min(trackWidth - MARKER_TICK_WIDTH, x - MARKER_TICK_WIDTH / 2));
  const labelPosition =
    ratio < 0.5 ? { alignSelf: "flex-start" as const, left: x } : { alignSelf: "flex-end" as const, right: trackWidth - x };

  return (
    <View style={paddingStyle} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View
        testID={`${testIDPrefix}-tick`}
        style={{
          position: "absolute",
          [placement === "above" ? "bottom" : "top"]: 0,
          left: tickLeft,
          width: MARKER_TICK_WIDTH,
          height: MARKER_TICK_HEIGHT,
          backgroundColor: color,
        }}
      />
      <Text
        testID={`${testIDPrefix}-marker`}
        numberOfLines={1}
        maxFontSizeMultiplier={NUMERIC_MAX_FONT_SIZE_MULTIPLIER}
        style={[textStyle, { fontVariant: ["tabular-nums"] }, labelPosition]}
      >
        {label}
      </Text>
    </View>
  );
}

type StepperProps = {
  label: string;
  value: number;
  /** 読み上げで値として伝える文言（例:「3回」） */
  spokenValue: string;
  suffix?: string;
  onDecrement: () => void;
  onIncrement: () => void;
  /** −/＋ボタンを押したとき。読み上げの調整操作（onDecrement/onIncrement）と分けて、新しい値の告知に使う */
  onPressDecrement: () => void;
  onPressIncrement: () => void;
  decrementDisabled?: boolean;
};

function Stepper({
  label,
  value,
  spokenValue,
  suffix,
  onDecrement,
  onIncrement,
  onPressDecrement,
  onPressIncrement,
  decrementDisabled,
}: StepperProps) {
  const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === "increment") onIncrement();
    if (event.nativeEvent.actionName === "decrement" && !decrementDisabled) onDecrement();
  };

  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Text
        style={{ fontSize: 13, fontWeight: "600", color: colors.onSurfaceVariant }}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {label}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable
          onPress={onPressDecrement}
          disabled={decrementDisabled}
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: "center",
            justifyContent: "center",
            opacity: decrementDisabled ? 0.4 : 1,
            backgroundColor: colors.surfaceContainer,
          }}
          accessibilityRole="button"
          accessibilityLabel={`${label}を減らす`}
        >
          <Icon name="remove" size={18} color={colors.onSurfaceVariant} />
        </Pressable>
        <Text
          style={{ minWidth: 40, textAlign: "center", fontSize: 16, fontWeight: "800", color: colors.onSurface, fontVariant: ["tabular-nums"] }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min: 0, now: value, text: spokenValue }}
          accessibilityActions={[
            { name: "increment", label: `${label}を増やす` },
            { name: "decrement", label: `${label}を減らす` },
          ]}
          onAccessibilityAction={handleAccessibilityAction}
        >
          {value}
          {suffix ? ` ${suffix}` : ""}
        </Text>
        <Pressable
          onPress={onPressIncrement}
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.surfaceContainer,
          }}
          accessibilityRole="button"
          accessibilityLabel={`${label}を増やす`}
        >
          <Icon name="add" size={18} color={colors.onSurfaceVariant} />
        </Pressable>
      </View>
    </View>
  );
}
