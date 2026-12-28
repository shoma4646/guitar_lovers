/**
 * チューナー画面
 *
 * タブを開いている間だけマイク入力からピッチを検出する（開始/停止ボタンは持たない）。
 * usePitchDetectorが検出のライフサイクルを担い、この画面は検出周波数を最寄りの弦・
 * セント差・針の角度へ変換して描画する。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, Pressable, Text, View, StyleSheet } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useRouter } from "expo-router";
import { Button } from "@/shared/components/atoms/Button";
import { Icon } from "@/shared/components/atoms/Icon";
import { IconButton } from "@/shared/components/atoms/IconButton";
import { SegmentedControl } from "@/shared/components/atoms/SegmentedControl";
import { TextButton } from "@/shared/components/atoms/TextButton";
import { Card } from "@/shared/components/molecules/Card";
import { ScreenFrame } from "@/shared/components/molecules/ScreenFrame";
import { colors, radius, textStyles } from "@/shared/theme";
import { semantic } from "@/shared/theme/semantic";
import { NUMERIC_MAX_FONT_SIZE_MULTIPLIER } from "@/shared/constants/layout";
import { tuningPresets, TuningPresetKey } from "@/shared/constants/tuning";
import { DEFAULT_TUNER_SETTINGS } from "@/shared/lib/schemas/tunerSettings";
import { useTunerSettings } from "@/features/tuner/api/useTunerSettings";
import { useSaveTunerSettings } from "@/features/tuner/api/useSaveTunerSettings";
import { ErrorBoundary } from "@/shared/components/molecules/ErrorBoundary";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { useIsShortScreen } from "@/shared/hooks/useIsShortScreen";
import { useAnnounceOnChange } from "@/shared/hooks/useAnnounceOnChange";
import { useKeepAwakeWhileFocused } from "@/shared/hooks/useKeepAwakeWhileFocused";
import {
  usePitchDetector,
  type PitchDetectorStatus,
} from "@/features/tuner/hooks/usePitchDetector";
import { useTuningAnnouncement } from "@/features/tuner/hooks/useTuningAnnouncement";
import { useTunedStrings } from "@/features/tuner/hooks/useTunedStrings";
import { NeedleMeter } from "@/features/tuner/components/NeedleMeter";
import { shouldKeepAwakeWhileTuning, TUNER_KEEP_AWAKE_TAG } from "@/features/tuner/lib/keepAwake";
import {
  frequencyToNote,
  nearestStringInPreset,
} from "@/features/tuner/lib/pitch";
import { describeTuning, tuningColor, tuningState } from "@/features/tuner/lib/meter";
import { hzDisplayDigits, inputLevelDisplayDigits } from "@/features/tuner/lib/displayDigits";

/** 各弦の表示番号（6弦〜1弦） */
const STRING_NUMBERS = [6, 5, 4, 3, 2, 1];

/** 音名の行の高さ。未検出時も同じ高さを確保して、音を拾った瞬間にレイアウトが動かないようにする */
const NOTE_LINE_HEIGHT = 96;

/** 縦に余裕が無い画面での音名の行の高さと、針のメーターの直径。弦のマスがタブバーに隠れない大きさ */
const COMPACT_NOTE_LINE_HEIGHT = 64;
const COMPACT_METER_DIAMETER = 176;

/** セント値を `+12 cents` 形式に整形。針の可動範囲（±50）を超える場合はその旨を示す */
function formatCents(cents: number): string {
  if (cents > 50) return "+50 cents以上";
  if (cents < -50) return "-50 cents以下";
  const sign = cents > 0 ? "+" : "";
  return `${sign}${Math.round(cents)} cents`;
}

/** 検出音がプリセット内のどの弦にも該当しないときに出す実際の音名（例: "G4"） */
function freeNoteLabelOf(hz: number): string {
  const detected = frequencyToNote(hz);
  return `${detected.noteName}${detected.octave}`;
}

/** 画面に出す周波数・弦・セント差・音名と、許容範囲内かどうかをまとめたキー。変わったときだけ検出値を受け取る */
function tunerDisplayKey(hz: number | null, notes: string[]): string | null {
  if (hz === null) return null;
  const nearest = nearestStringInPreset(hz, notes);
  const reading =
    nearest === null
      ? freeNoteLabelOf(hz)
      : `${nearest.index}|${formatCents(nearest.cents)}|${tuningState(nearest.cents)}`;
  return `${hzDisplayDigits(hz)}|${reading}`;
}

/** マイクの許可を求める・断られたときに出す用途の説明。プライバシーポリシー・FAQと同じ内容にそろえる */
const MIC_PERMISSION_EXPLANATION =
  "チューナーはマイクで弦の音を拾います。音声は端末内で処理し、保存・送信しません";

type MicChipTone = "active" | "paused" | "warning";

const MIC_CHIP_DOT_COLOR: Record<MicChipTone, string> = {
  active: semantic.tunerInTune,
  paused: semantic.tunerIdle,
  warning: semantic.tunerOff,
};

/** ヘッダーのマイク状態チップ。タップで一時停止/再開をトグルする */
function MicStatusChip({
  label,
  tone,
  onPress,
  hint,
}: {
  label: string;
  tone: MicChipTone;
  onPress?: () => void;
  /** 押すと何が起きるかの読み上げ（押せない状態では無し） */
  hint?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !onPress }}
      className={onPress ? "active:opacity-80" : undefined}
      style={[styles.micChip, { opacity: onPress ? 1 : 0.7 }]}
    >
      <View style={[styles.micChipDot, { backgroundColor: MIC_CHIP_DOT_COLOR[tone] }]} />
      <Text style={styles.micChipLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
    </Pressable>
  );
}

/** 現在のマイク状態からヘッダーチップの表示内容を決める */
function getMicChipConfig(
  status: PitchDetectorStatus,
  pausedByUser: boolean,
  pause: () => void,
  resume: () => void,
): { label: string; tone: MicChipTone; onPress?: () => void; hint?: string } {
  if (pausedByUser) return { label: "一時停止中", tone: "paused", onPress: resume, hint: "タップで再開" };
  if (status === "listening") {
    return { label: "マイク入力中", tone: "active", onPress: pause, hint: "タップで一時停止" };
  }
  if (status === "needsPermission") return { label: "マイク未許可", tone: "paused" };
  if (status === "denied" || status === "blocked") return { label: "マイク未許可", tone: "warning" };
  if (status === "error") return { label: "マイクエラー", tone: "warning", onPress: resume, hint: "タップで再試行" };
  return { label: "準備中…", tone: "paused" };
}

type BadgeTone = "in" | "warn" | "idle";

const BADGE_STYLE: Record<BadgeTone, { bg: string; fg: string }> = {
  in: { bg: colors.primaryFixed, fg: colors.onPrimaryFixedVariant },
  warn: { bg: colors.errorContainer, fg: colors.onErrorContainer },
  idle: { bg: colors.surfaceContainer, fg: colors.onSurfaceVariant },
};

export function TunerScreen() {
  const router = useRouter();
  const tunerSettings = useTunerSettings();
  const { mutate: saveTunerSettings } = useSaveTunerSettings();
  const [chosenPreset, setChosenPreset] = useState<TuningPresetKey | null>(null);
  const isPresetLoading = chosenPreset === null && tunerSettings.isPending;
  const selectedPreset =
    chosenPreset ?? tunerSettings.data?.preset ?? DEFAULT_TUNER_SETTINGS.preset;
  const preset = tuningPresets[selectedPreset];
  const hzDisplayKey = useCallback(
    (detectedHz: number | null) => tunerDisplayKey(detectedHz, preset.notes),
    [preset],
  );
  const {
    status,
    hz: detectedHz,
    inputLevelDb,
    pausedByUser,
    pausedForSilence,
    pause,
    resume,
    requestPermission,
  } = usePitchDetector(hzDisplayKey);
  // 保存したプリセットを読み終えるまでは、既定のスタンダードで「締める/緩める」を出さない
  const hz = isPresetLoading ? null : detectedHz;
  useKeepAwakeWhileFocused(shouldKeepAwakeWhileTuning(status), TUNER_KEEP_AWAKE_TAG);

  const compact = useIsShortScreen();
  const reducedMotion = useReducedMotion();
  const noteOpacity = useSharedValue(1);
  const lastNoteRef = useRef<string | null>(null);

  const nearest = useMemo(
    () => (hz === null ? null : nearestStringInPreset(hz, preset.notes)),
    [hz, preset],
  );
  const { tunedStrings, resetTunedStrings } = useTunedStrings(nearest);
  const focusedStringIndex = nearest?.index ?? null;
  const cents = nearest?.cents ?? 0;
  /** 検出音がプリセット内のどの弦にも該当しないときの実際の音名（例: "G4"） */
  const freeNoteLabel = useMemo(
    () => (hz === null || nearest !== null ? null : freeNoteLabelOf(hz)),
    [hz, nearest],
  );

  const animateNoteChange = useCallback(() => {
    if (reducedMotion) return;
    noteOpacity.value = withSequence(
      withTiming(0, { duration: 100 }),
      withTiming(1, { duration: 200 }),
    );
  }, [noteOpacity, reducedMotion]);

  useEffect(() => {
    const note = nearest === null ? null : preset.notes[nearest.index];
    if (note !== null && lastNoteRef.current !== note) {
      animateNoteChange();
    }
    lastNoteRef.current = note;
  }, [nearest, preset, animateNoteChange]);

  const handleSelectPreset = useCallback(
    (key: TuningPresetKey) => {
      if (isPresetLoading || key !== selectedPreset) saveTunerSettings({ preset: key });
      setChosenPreset(key);
      resetTunedStrings();
      lastNoteRef.current = null;
    },
    [isPresetLoading, resetTunedStrings, saveTunerSettings, selectedPreset],
  );

  const currentState = tuningState(cents);
  const hasSignal = focusedStringIndex !== null;
  const noteColor = tuningColor(currentState, hasSignal);
  const displayNote = hasSignal ? preset.notes[focusedStringIndex] : freeNoteLabel;
  const isJudging = status === "listening" && !pausedByUser && focusedStringIndex !== null;

  useTuningAnnouncement(
    isJudging
      ? {
          stringNumber: STRING_NUMBERS[focusedStringIndex],
          state: currentState,
          tuned: tunedStrings[focusedStringIndex],
        }
      : null,
  );

  const stringCentsText =
    focusedStringIndex !== null
      ? `${STRING_NUMBERS[focusedStringIndex]}弦 ・ ${formatCents(cents)}`
      : freeNoteLabel
        ? "近い弦が見つかりません"
        : "-- cents";

  const badgeText = pausedForSilence
    ? "しばらく音が無いので一時停止しました"
    : pausedByUser
      ? "一時停止中です"
      : status === "needsPermission"
        ? "マイクの許可が必要です"
        : status === "denied" || status === "blocked"
        ? "マイクの利用が許可されていません"
        : status === "error"
          ? "マイクを開始できませんでした"
          : status === "requesting"
            ? "準備中です"
            : focusedStringIndex !== null
              ? describeTuning(currentState, `${STRING_NUMBERS[focusedStringIndex]}弦`)
              : "弦を1本ずつ鳴らしてください";

  const stoppedWithoutUserAction =
    pausedForSilence ||
    (!pausedByUser &&
      (status === "error" || status === "needsPermission" || status === "denied" || status === "blocked"));
  // 告知APIはiOSとAndroidの両方で読まれる。バッジにライブリージョンも付けると、Androidで二重に読まれる
  useAnnounceOnChange(stoppedWithoutUserAction ? badgeText : null);

  const badgeTone: BadgeTone = pausedByUser
    ? "idle"
    : status === "denied" || status === "blocked" || status === "error"
      ? "warn"
      : status === "requesting" || status === "needsPermission"
        ? "idle"
        : focusedStringIndex !== null
          ? currentState === "in"
            ? "in"
            : "warn"
          : "idle";

  const badgeStyle = BADGE_STYLE[badgeTone];
  const micChipConfig = getMicChipConfig(status, pausedByUser, pause, resume);
  const showsMicPermissionGuide =
    status === "needsPermission" || status === "denied" || status === "blocked";
  const resumeActionLabel = pausedByUser ? "再開する" : status === "error" ? "もう一度試す" : null;

  const noteAnimatedStyle = useAnimatedStyle(() => ({ opacity: noteOpacity.value }));

  const presetItems = (Object.keys(tuningPresets) as TuningPresetKey[]).map((key) => ({
    value: key,
    label: tuningPresets[key].label,
  }));

  return (
    <ErrorBoundary>
      <ScreenFrame>
        <View style={styles.headerRow}>
          <Text
            accessibilityRole="header"
            style={styles.headerTitle}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            maxFontSizeMultiplier={1.3}
          >
            チューナー
          </Text>
          <MicStatusChip {...micChipConfig} />
          <IconButton
            name="settings"
            accessibilityLabel="設定を開く"
            onPress={() => router.push("/settings")}
          />
        </View>

        <SegmentedControl
          items={presetItems}
          value={selectedPreset}
          onChange={handleSelectPreset}
          role="radio"
          accessibilityLabel="チューニングプリセット"
        />

        <Card elevation="low" padding={compact ? 12 : 20}>
          <View style={{ gap: compact ? 8 : 12 }}>
            <View style={styles.hzRow}>
              <Text style={styles.hzText}>{`${hzDisplayDigits(hz) ?? "--"} Hz`}</Text>
              <Text style={styles.levelText}>
                {`入力レベル ${inputLevelDisplayDigits(inputLevelDb) ?? "--"} dB`}
              </Text>
            </View>

            <NeedleMeter
              cents={cents}
              hasSignal={hasSignal}
              state={currentState}
              maxDiameter={compact ? COMPACT_METER_DIAMETER : undefined}
            />

            <View testID="tuner-note-area" style={compact ? styles.noteAreaCompact : styles.noteArea}>
              <View style={compact ? styles.noteBoxCompact : styles.noteBox}>
                {displayNote === null ? (
                  <Text
                    testID="tuner-note"
                    accessibilityLabel="音を検出していません"
                    style={[styles.noteIdleText, { color: noteColor }]}
                  >
                    —
                  </Text>
                ) : (
                  <Animated.Text
                    testID="tuner-note"
                    maxFontSizeMultiplier={compact ? 1 : NUMERIC_MAX_FONT_SIZE_MULTIPLIER}
                    style={[styles.noteText, compact && styles.noteTextCompact, noteAnimatedStyle, { color: noteColor }]}
                  >
                    {displayNote}
                  </Animated.Text>
                )}
              </View>
              <Text
                testID="tuner-cents"
                numberOfLines={compact ? 1 : undefined}
                adjustsFontSizeToFit={compact}
                style={[styles.stringCentsText, compact && styles.stringCentsTextCompact]}
              >
                {stringCentsText}
              </Text>
            </View>

            <View style={[styles.badge, { backgroundColor: badgeStyle.bg }]}>
              <Text style={[styles.badgeText, { color: badgeStyle.fg }]}>{badgeText}</Text>
            </View>

            {showsMicPermissionGuide && (
              <View style={styles.permissionGuide}>
                <Text style={styles.permissionText}>{MIC_PERMISSION_EXPLANATION}</Text>
                {status === "needsPermission" && (
                  <Button label="マイクを許可" icon="mic" onPress={requestPermission} />
                )}
                {status === "denied" && (
                  <Button label="もう一度許可" variant="tonal" onPress={requestPermission} />
                )}
                {status !== "needsPermission" && (
                  <TextButton
                    label="設定を開く"
                    accessibilityLabel="端末の設定を開く"
                    onPress={() => void Linking.openSettings()}
                  />
                )}
              </View>
            )}

            {resumeActionLabel !== null && (
              <TextButton label={resumeActionLabel} onPress={resume} style={styles.textAction} />
            )}
          </View>
        </Card>

        <View style={styles.stringGrid}>
          {preset.notes.map((note, idx) => {
            const isFocused = idx === focusedStringIndex;
            const isTunedString = tunedStrings[idx];
            const stringNum = STRING_NUMBERS[idx];

            return (
              <View
                key={idx}
                style={[
                  styles.stringCell,
                  isTunedString
                    ? { backgroundColor: colors.primaryFixed, borderWidth: 0 }
                    : isFocused
                      ? { borderWidth: 2, borderColor: colors.primary }
                      : { borderWidth: 1, borderColor: colors.outlineVariant },
                ]}
                accessible
                accessibilityRole="text"
                accessibilityState={{ selected: isFocused }}
                accessibilityLabel={`${stringNum}弦 ${note} ${isTunedString ? "チューニング完了" : "未チューニング"}`}
              >
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={NUMERIC_MAX_FONT_SIZE_MULTIPLIER}
                  style={[
                    styles.stringNumberText,
                    {
                      color: isTunedString
                        ? colors.onPrimaryFixedVariant
                        : isFocused
                          ? colors.primary
                          : colors.onSurfaceVariant,
                    },
                  ]}
                >
                  {stringNum}弦
                </Text>
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={NUMERIC_MAX_FONT_SIZE_MULTIPLIER}
                  style={[
                    styles.stringNoteText,
                    { color: isTunedString ? colors.onPrimaryFixedVariant : colors.onSurface },
                  ]}
                >
                  {note}
                </Text>
                {isTunedString && (
                  <View testID="string-tuned-check" style={styles.stringTunedCheck}>
                    <Icon name="check" size={12} color={colors.onPrimaryFixedVariant} />
                  </View>
                )}
              </View>
            );
          })}
        </View>

        <Text style={styles.referencePitchText}>基準ピッチ A = 440 Hz</Text>
      </ScreenFrame>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerTitle: {
    flex: 1,
    fontSize: 22,
    fontWeight: "800",
    color: colors.onSurface,
  },
  micChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 16,
    backgroundColor: colors.surfaceContainer,
  },
  micChipDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  micChipLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.onSurfaceVariant,
  },
  hzRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  hzText: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.onSurfaceVariant,
    fontVariant: ["tabular-nums"],
  },
  levelText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.onSurfaceVariant,
    fontVariant: ["tabular-nums"],
  },
  noteArea: {
    alignItems: "center",
  },
  noteAreaCompact: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  noteBoxCompact: {
    // 音名とセント値の幅の割合を固定し、桁数が変わっても音名が左右に動かないようにする
    flex: 2,
    height: COMPACT_NOTE_LINE_HEIGHT,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  noteTextCompact: {
    fontSize: 56,
    lineHeight: COMPACT_NOTE_LINE_HEIGHT,
    letterSpacing: -3.36, // -0.06em × 56
  },
  noteBox: {
    height: NOTE_LINE_HEIGHT,
    justifyContent: "center",
  },
  noteText: {
    fontSize: 88,
    fontWeight: "800",
    lineHeight: NOTE_LINE_HEIGHT,
    letterSpacing: -5.28, // -0.06em × 88
    fontVariant: ["tabular-nums"],
  },
  noteIdleText: {
    fontSize: 40,
    fontWeight: "400",
  },
  stringCentsText: {
    marginTop: 4,
    fontSize: 15,
    fontWeight: "700",
    color: colors.onSurfaceVariant,
    fontVariant: ["tabular-nums"],
  },
  stringCentsTextCompact: {
    flex: 3,
    marginTop: 0,
  },
  badge: {
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: "700",
  },
  textAction: {
    alignSelf: "center",
  },
  permissionGuide: {
    alignItems: "center",
    // 「設定を開く」の hitSlop（16pt）が上のボタンに重ならない間隔
    gap: 20,
  },
  permissionText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.onSurfaceVariant,
    textAlign: "center",
  },
  stringGrid: {
    flexDirection: "row",
    gap: 8,
  },
  stringCell: {
    flex: 1,
    height: 68,
    borderRadius: radius.lg,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: colors.surfaceContainerLowest,
  },
  stringNumberText: {
    ...textStyles.labelXs,
    fontWeight: "700",
  },
  stringTunedCheck: {
    position: "absolute",
    top: 4,
    right: 4,
  },
  stringNoteText: {
    fontSize: 15,
    fontWeight: "800",
  },
  referencePitchText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    textAlign: "center",
  },
});
