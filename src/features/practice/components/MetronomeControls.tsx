/**
 * メトロノームの表示とBPM操作
 *
 * 音出し自体はuseMetronomeEngine（PracticeScreen側で保持）が持ち、ここは表示とBPM操作だけを担当する。
 * 今鳴っている拍は親からpropsで受けず、拍ストアをここで直接購読する（拍ごとに親を描き直さないため）。
 * PracticeControlPanel（動画読み込み後）とPracticeMenuSheet（メトロノーム単体利用）の両方から
 * 同じ道具として使う。
 */

import { useCallback, useEffect } from "react";
import { AccessibilityInfo, Pressable, Text, View, type AccessibilityActionEvent } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { Icon } from "@/shared/components/atoms/Icon";
import { RoundToggleButton } from "@/shared/components/atoms/RoundToggleButton";
import { colors, textStyles } from "@/shared/theme";
import { BPM_MAX, BPM_MIN } from "@/shared/constants/bpm";
import { nextBeatsPerBar, type BeatsPerBar } from "@/shared/constants/meter";
import { NUMERIC_MAX_FONT_SIZE_MULTIPLIER } from "@/shared/constants/layout";
import { useHoldRepeat } from "@/shared/hooks/useHoldRepeat";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { EASING, ms } from "@/shared/lib/motion";
import { useMetronomeBeatStore } from "@/stores/metronomeBeat";

type Props = {
  bpm: number;
  enabled: boolean;
  beatsPerBar: BeatsPerBar;
  onChangeBeatsPerBar: (beatsPerBar: BeatsPerBar) => void;
  onStepBpm: (delta: number) => void;
  onToggleEnabled: () => void;
  /** 練習中フレーズがあるときだけ表示する「前回◯BPM・卒業まであとN」 */
  phraseProgress?: { lastReachedBpm: number; bpmToGraduate: number } | null;
};

function ignoreTap() {}

export function MetronomeControls({
  bpm,
  enabled,
  beatsPerBar,
  onChangeBeatsPerBar,
  onStepBpm,
  onToggleEnabled,
  phraseProgress,
}: Props) {
  const activeBeat = useMetronomeBeatStore((s) => s.activeBeat);
  const beatDots = Array.from({ length: beatsPerBar }, (_, i) => i);

  const decHold = useHoldRepeat(() => onStepBpm(-1));
  const incHold = useHoldRepeat(() => onStepBpm(1));

  const reduced = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!enabled) return;
    pulse.value = withSequence(
      withTiming(1.3, { duration: ms(reduced, "fast"), easing: EASING.decelerate }),
      withTiming(1, { duration: ms(reduced, "fast"), easing: EASING.accelerate }),
    );
  }, [activeBeat, enabled, reduced, pulse]);
  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  const handleTempoAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName === "increment") onStepBpm(1);
      if (event.nativeEvent.actionName === "decrement") onStepBpm(-1);
    },
    [onStepBpm],
  );
  const handleChangeBeatsPerBar = () => {
    const next = nextBeatsPerBar(beatsPerBar);
    onChangeBeatsPerBar(next);
    AccessibilityInfo.announceForAccessibility(`拍子 ${next}拍`);
  };
  const tempoValueText = phraseProgress
    ? `${bpm} BPM、前回 ${phraseProgress.lastReachedBpm}、卒業まであと${phraseProgress.bpmToGraduate}`
    : `${bpm} BPM`;

  return (
    <View
      testID="metronome-row"
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
      }}
    >
      <Pressable
        onPress={decHold.onPress}
        onPressIn={decHold.onPressIn}
        onPressOut={decHold.onPressOut}
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: `${colors.primaryContainer}33`,
        }}
        accessibilityRole="button"
        accessibilityLabel="メトロノームBPMを1下げる"
        accessibilityHint="長押しで連続変更"
      >
        <Icon name="remove" size={20} color={colors.primary} />
      </Pressable>

      <View
        testID="metronome-tempo-column"
        // 伸ばすと幅375以上で＋とメトロノームの間隔が詰まるため、縮むだけにする
        style={{ alignItems: "center", flexShrink: 1, minWidth: 0 }}
      >
        <View
          testID="metronome-tempo"
          style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="メトロノームのテンポ"
          accessibilityValue={{ min: BPM_MIN, max: BPM_MAX, now: bpm, text: tempoValueText }}
          accessibilityActions={[
            { name: "increment", label: "1上げる" },
            { name: "decrement", label: "1下げる" },
          ]}
          onAccessibilityAction={handleTempoAction}
          // 渡さないと、VoiceOverのダブルタップが要素の中央へのタップに代わり、押せる範囲を広げた拍の点に当たる
          onAccessibilityTap={ignoreTap}
        >
          <Animated.Text
            testID="metronome-bpm-value"
            maxFontSizeMultiplier={NUMERIC_MAX_FONT_SIZE_MULTIPLIER}
            style={[
              { fontSize: 36, fontWeight: "800", color: colors.onSurface, fontVariant: ["tabular-nums"] },
              pulseStyle,
            ]}
          >
            {bpm}
          </Animated.Text>
          <Text style={{ fontSize: 12, fontWeight: "600", color: colors.onSurfaceVariant }}>BPM</Text>
        </View>
        <Pressable
          testID="metronome-beats"
          onPress={handleChangeBeatsPerBar}
          // 行の高さは増やせないため、押しても何も起きない上のBPMの数字まで押せる範囲を広げる
          hitSlop={{ top: 28, bottom: 10, left: 16, right: 16 }}
          accessibilityRole="button"
          accessibilityLabel={`拍子 ${beatsPerBar}拍、タップで変更`}
          style={{ flexDirection: "row", gap: 4, marginTop: 2 }}
        >
          {beatDots.map((i) => (
            <Animated.View
              key={i}
              testID={`metronome-beat-dot-${i}`}
              style={[
                {
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: enabled && i === activeBeat ? colors.primary : colors.outlineVariant,
                },
                i === activeBeat ? pulseStyle : null,
              ]}
            />
          ))}
        </Pressable>
        {phraseProgress && (
          // 上の拍の点の押せる範囲と重なるため、触れた位置の判定を譲る
          <View pointerEvents="none" style={{ maxWidth: "100%" }}>
            <Text
              testID="metronome-phrase-progress"
              // テンポの値と一緒に読み上げるため、単独では読ませない
              accessible={false}
              importantForAccessibility="no"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={{
                ...textStyles.labelXs,
                color: colors.onSurfaceVariant,
                marginTop: 2,
                alignSelf: "stretch",
                textAlign: "center",
              }}
            >
              前回 {phraseProgress.lastReachedBpm} ・ 卒業まであと{phraseProgress.bpmToGraduate}
            </Text>
          </View>
        )}
      </View>

      <Pressable
        onPress={incHold.onPress}
        onPressIn={incHold.onPressIn}
        onPressOut={incHold.onPressOut}
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: `${colors.primaryContainer}33`,
        }}
        accessibilityRole="button"
        accessibilityLabel="メトロノームBPMを1上げる"
        accessibilityHint="長押しで連続変更"
      >
        <Icon name="add" size={20} color={colors.primary} />
      </Pressable>

      <RoundToggleButton
        name="metronome"
        active={enabled}
        accessibilityRole="switch"
        accessibilityLabel="メトロノームの開始・停止"
        onPress={onToggleEnabled}
        iconStyle={enabled ? pulseStyle : undefined}
      />
    </View>
  );
}
