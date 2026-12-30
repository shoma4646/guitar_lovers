/**
 * 練習中の操作パネル
 *
 * ABループ・シークバー・A/B点・ブックマーク・区間保存・メトロノームを1枚のCardにまとめる。
 * メトロノームの音出し自体はPracticeScreen側のuseMetronomeEngineが持ち、ここは表示とBPM操作の
 * 委譲だけを担当する（動画エラーでこのパネルごと消えても音が止まらないようにするため）。
 */

import { type AccessibilityActionEvent, Pressable, Text, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { Card } from "@/shared/components/molecules/Card";
import { Divider } from "@/shared/components/atoms/Divider";
import { Icon } from "@/shared/components/atoms/Icon";
import { IconButton } from "@/shared/components/atoms/IconButton";
import { Toggle } from "@/shared/components/atoms/Toggle";
import { colors, radius, textStyles } from "@/shared/theme";
import { formatDuration, formatSpokenDuration, shouldShowHours } from "@/features/practice/lib/formatters";
import { isValidLoopRange } from "@/features/practice/lib/abLoop";
import type { BeatsPerBar } from "@/shared/constants/meter";
import { PracticeSeekBar } from "./PracticeSeekBar";
import { MetronomeControls } from "./MetronomeControls";
import type { ABLoop } from "@/shared/types/models";

/** A点/B点として設定する再生位置をいつの時点で読むか */
export type PointTimeSource = "pressIn" | "now";

type Props = {
  /** 縦に余裕が無い画面で、行の間隔を詰めるか */
  compact?: boolean;
  abLoop: ABLoop;
  /** プレイヤーの準備ができたか。準備前は再生位置を使う操作（シーク・A/B点・ブックマーク・保存）を無効にする */
  isPlayerReady: boolean;
  currentTimeShared: SharedValue<number>;
  /** 動画の総時間（秒）。分からない間はnullで、シークバーを操作できない */
  duration: number | null;
  /** 動画が再生中か。ループの休みの間も再生中とみなす */
  isPlaying: boolean;
  onTogglePlaying: () => void;
  /** A点から再生する */
  onPlayFromA: () => void;
  onToggleLoop: () => void;
  onClearLoop: () => void;
  /** 練習中フレーズの区間のままか。そのままの間は解除ボタンを出さない（誤タップで区間を失わないため） */
  isAtActivePhraseRange: boolean;
  /** A点/B点ボタンのタップ = 設定済みのその位置へ非破壊で移動（未設定なら何もしない） */
  onTapPoint: (point: "A" | "B") => void;
  /** A点/B点ボタンに指が触れた瞬間。長押しで設定するときは、この時点の再生位置を使う */
  onPressInPoint: () => void;
  /**
   * A点/B点ボタンの長押し（未設定時はタップ・読み上げ用の操作でも呼ぶ） = 再生位置をその点として設定
   * `at` が "pressIn" なら指が触れた時点、"now" なら呼んだ時点の再生位置を使う
   */
  onSetPoint: (point: "A" | "B", at: PointTimeSource) => void;
  onScrubStart: () => void;
  onScrubEnd: (time: number) => void;
  onScrubCancel: () => void;
  bookmarkCount: number;
  onAddBookmark: () => void;
  onOpenSavePhrase: () => void;
  /** 保存済みフレーズが0本か。0本で区間が有効なら保存ボタンの意味を文字でも示す */
  hasNoPhrases: boolean;
  /** 「フレーズとして保存」の上に出す案内文。出さないならnull */
  saveGuide?: string | null;
  metronomeBpm: number;
  metronomeEnabled: boolean;
  metronomeBeatsPerBar: BeatsPerBar;
  onChangeMetronomeBeatsPerBar: (beatsPerBar: BeatsPerBar) => void;
  onStepMetronomeBpm: (delta: number) => void;
  onToggleMetronome: () => void;
  /** 練習中フレーズがあるときだけ表示する「前回◯BPM・卒業まであとN」の材料 */
  phraseProgress: { lastReachedBpm: number; bpmToGraduate: number } | null;
};

export function PracticeControlPanel({
  compact = false,
  abLoop,
  isPlayerReady,
  currentTimeShared,
  duration,
  isPlaying,
  onTogglePlaying,
  onPlayFromA,
  onToggleLoop,
  onClearLoop,
  isAtActivePhraseRange,
  onTapPoint,
  onPressInPoint,
  onSetPoint,
  onScrubStart,
  onScrubEnd,
  onScrubCancel,
  bookmarkCount,
  onAddBookmark,
  onOpenSavePhrase,
  hasNoPhrases,
  saveGuide = null,
  metronomeBpm,
  metronomeEnabled,
  metronomeBeatsPerBar,
  onChangeMetronomeBeatsPerBar,
  onStepMetronomeBpm,
  onToggleMetronome,
  phraseProgress,
}: Props) {
  const pointsWithHours = shouldShowHours(duration ?? 0, abLoop.pointA ?? 0, abLoop.pointB ?? 0);
  const canSavePhrase = isPlayerReady && isValidLoopRange(abLoop);
  const showSavePhraseLabel = hasNoPhrases && isValidLoopRange(abLoop);
  const canToggleLoop = isValidLoopRange(abLoop);
  const canPlayFromA = isPlayerReady && abLoop.pointA !== null;
  const showClearLoop = !isAtActivePhraseRange && (abLoop.pointA !== null || abLoop.pointB !== null);

  return (
    <Card padding={compact ? 8 : 12} style={compact ? { gap: 4, paddingTop: 4 } : { gap: 8 }}>
      <View
        testID="ab-loop-header"
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          // スイッチの下側のタップ領域に、シークバーが重ならない間隔を残す
          marginBottom: compact ? 4 : 0,
        }}
      >
        <Text accessibilityRole="header" style={{ fontSize: 13, fontWeight: "700", color: colors.onSurface }}>
          ABループ
        </Text>
        <Pressable
          onPress={onPlayFromA}
          disabled={!canPlayFromA}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canPlayFromA }}
          accessibilityLabel="A点から再生"
          style={{
            flexShrink: 1,
            height: 44,
            marginLeft: "auto",
            paddingHorizontal: 8,
            justifyContent: "center",
            opacity: canPlayFromA ? 1 : 0.4,
          }}
        >
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
            style={{ fontSize: 13, fontWeight: "700", color: colors.primary }}
          >
            A点から再生
          </Text>
        </Pressable>
        <View testID="ab-loop-header-actions" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {showClearLoop && (
            <IconButton name="close" size={18} accessibilityLabel="ABループを解除" onPress={onClearLoop} />
          )}
          <Toggle
            value={abLoop.enabled}
            onValueChange={onToggleLoop}
            disabled={!canToggleLoop}
            hitSlop={{ top: 10, bottom: 10, left: 0, right: 8 }}
            accessibilityLabel="ABループの有効・無効"
          />
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        <Pressable
          testID="play-toggle"
          onPress={onTogglePlaying}
          disabled={!isPlayerReady}
          accessibilityRole="button"
          accessibilityState={{ disabled: !isPlayerReady }}
          accessibilityLabel={isPlaying ? "一時停止" : "再生"}
          style={{
            width: 48,
            height: 48,
            borderRadius: 24,
            alignItems: "center",
            justifyContent: "center",
            opacity: isPlayerReady ? 1 : 0.4,
            backgroundColor: colors.primary,
          }}
        >
          <Icon name={isPlaying ? "pause" : "play_arrow"} size={26} color={colors.onPrimary} />
        </Pressable>
        {/* 端まで動かしたつまみがカードの外へ出ないよう、右に半径ぶんの余白を取る */}
        <View style={{ flex: 1, marginRight: 8 }}>
          <PracticeSeekBar
            currentTimeShared={currentTimeShared}
            duration={duration ?? 0}
            abLoop={abLoop}
            onScrubStart={onScrubStart}
            onScrubEnd={onScrubEnd}
            onScrubCancel={onScrubCancel}
            disabled={!isPlayerReady || duration === null}
          />
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <PointButton
          label="A"
          time={abLoop.pointA}
          withHours={pointsWithHours}
          onTap={() => onTapPoint("A")}
          onPressIn={onPressInPoint}
          onSetPoint={(at) => onSetPoint("A", at)}
          disabled={!isPlayerReady}
        />
        <PointButton
          label="B"
          time={abLoop.pointB}
          withHours={pointsWithHours}
          onTap={() => onTapPoint("B")}
          onPressIn={onPressInPoint}
          onSetPoint={(at) => onSetPoint("B", at)}
          disabled={!isPlayerReady}
        />
        <Pressable
          onPress={onAddBookmark}
          disabled={!isPlayerReady}
          style={{
            height: 44,
            paddingHorizontal: 12,
            borderRadius: radius.md,
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            opacity: isPlayerReady ? 1 : 0.4,
            backgroundColor: colors.surfaceContainer,
          }}
          accessibilityRole="button"
          accessibilityState={{ disabled: !isPlayerReady }}
          accessibilityLabel={`ブックマークを追加。現在${bookmarkCount}件`}
        >
          <Icon name="bookmark" size={18} color={colors.onSurfaceVariant} />
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.onSurfaceVariant, fontVariant: ["tabular-nums"] }}>
            {bookmarkCount}
          </Text>
        </Pressable>
        <Pressable
          onPress={onOpenSavePhrase}
          disabled={!canSavePhrase}
          style={{
            width: 44,
            height: 44,
            borderRadius: radius.md,
            alignItems: "center",
            justifyContent: "center",
            opacity: canSavePhrase ? 1 : 0.4,
            backgroundColor: colors.primaryFixed,
          }}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSavePhrase }}
          accessibilityLabel="この区間を新しいフレーズにする"
        >
          <Icon name="content_cut" size={18} color={colors.onPrimaryFixedVariant} />
        </Pressable>
      </View>

      {saveGuide !== null && (
        <Text style={{ fontSize: 13, lineHeight: 20, color: colors.onSurfaceVariant }}>{saveGuide}</Text>
      )}

      {showSavePhraseLabel ? (
        <Pressable
          onPress={onOpenSavePhrase}
          disabled={!canSavePhrase}
          // 上下のボタン列との間が狭く hitSlop だと隣のボタンの押下を奪うため、本体の高さで44ptを取る
          style={{
            minHeight: 44,
            minWidth: 44,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 4,
            opacity: canSavePhrase ? 1 : 0.4,
          }}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSavePhrase }}
          accessibilityLabel="この区間をフレーズとして保存"
        >
          <Icon name="content_cut" size={14} color={colors.primary} />
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.primary }}>
            フレーズとして保存
          </Text>
        </Pressable>
      ) : isValidLoopRange(abLoop) ? null : (
        <Text style={{ ...textStyles.labelXs, fontWeight: "400", color: colors.onSurfaceVariant }}>
          タップでその位置へ移動（未設定ならその位置を設定）・長押しで地点を設定し直す
        </Text>
      )}

      <Divider />

      <MetronomeControls
        bpm={metronomeBpm}
        enabled={metronomeEnabled}
        beatsPerBar={metronomeBeatsPerBar}
        onChangeBeatsPerBar={onChangeMetronomeBeatsPerBar}
        onStepBpm={onStepMetronomeBpm}
        onToggleEnabled={onToggleMetronome}
        phraseProgress={phraseProgress}
      />
    </Card>
  );
}

type PointButtonProps = {
  label: "A" | "B";
  time: number | null;
  /** 時の桁を付けて表示するか（A/B両方で揃える） */
  withHours: boolean;
  /** タップ（設定済みのみ）: 位置へ移動 */
  onTap: () => void;
  onPressIn: () => void;
  /** 長押し（指が触れた時点の位置）、および未設定時のタップ・読み上げ用の操作（呼んだ時点の位置）: 再生位置を設定 */
  onSetPoint: (at: PointTimeSource) => void;
  disabled: boolean;
};

function PointButton({ label, time, withHours, onTap, onPressIn, onSetPoint, disabled }: PointButtonProps) {
  const set = time !== null;

  const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (!disabled && event.nativeEvent.actionName === "longpress") onSetPoint("now");
  };

  return (
    <Pressable
      onPress={set ? onTap : () => onSetPoint("now")}
      onPressIn={onPressIn}
      onLongPress={() => onSetPoint("pressIn")}
      disabled={disabled}
      style={{
        flex: 1,
        height: 44,
        borderRadius: radius.md,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.4 : 1,
        backgroundColor: set ? colors.primaryFixed : colors.surfaceContainer,
      }}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={`${label}点${set ? `、${formatSpokenDuration(time)}へ移動` : "、未設定"}`}
      accessibilityHint={set ? "タップでその位置へ移動。長押しで現在位置に設定し直す" : "タップでこの位置を設定"}
      accessibilityActions={[{ name: "longpress", label: `${label}点を設定` }]}
      onAccessibilityAction={handleAccessibilityAction}
    >
      <Text
        style={{
          fontSize: 13,
          fontWeight: "700",
          color: set ? colors.onPrimaryFixedVariant : colors.onSurfaceVariant,
          fontVariant: ["tabular-nums"],
        }}
      >
        {label} {set ? formatDuration(time, { withHours }) : "未設定"}
      </Text>
    </Pressable>
  );
}
