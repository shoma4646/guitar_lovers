/**
 * 今日の1本カード
 *
 * 練習タブの主役。今日の分でまだ目標に届いていない先頭（今日の1本）を大きく見せ、
 * 前回BPM → 今日の目標BPMと進捗バー、開始ボタンをまとめる。
 * フレーズが0本のときは、動画の追加からフレーズ保存までの流れを案内する「はじめに」カードになる。
 * 今日の分を終えたら、完了を伝えるカードに替わる。
 * 全フレーズが卒業済みのときは、次のフレーズを足すための動画追加ボタンを出す。
 * 長押しと読み上げ用の操作で、他のフレーズ行と同じ整理（編集・アーカイブ・削除）ができる。
 */

import { useMemo } from "react";
import { View, Text, ActivityIndicator, Pressable } from "react-native";
import { Card } from "@/shared/components/molecules/Card";
import { ReadErrorCard } from "@/shared/components/molecules/ReadErrorCard";
import { Button } from "@/shared/components/atoms/Button";
import { ProgressBar } from "@/shared/components/atoms/ProgressBar";
import { colors, fontSize, radius, textStyles } from "@/shared/theme";
import { NUMERIC_MAX_FONT_SIZE_MULTIPLIER } from "@/shared/constants/layout";
import { usePracticePhrases } from "@/features/practice/api/usePracticePhrases";
import { usePhraseAttempts } from "@/features/practice/api/usePhraseAttempts";
import {
  pickExtraEntry,
  pickTodayPick,
  type TodayMenuPriority,
} from "@/features/practice/lib/progression";
import { summarizePhraseProgress } from "@/features/progress/lib/phraseProgress";
import { formatDuration, formatSpokenDuration, shouldShowHours } from "@/features/practice/lib/formatters";
import {
  PHRASE_ROW_HINT,
  phraseRowAccessibilityActionProps,
} from "@/features/practice/lib/phraseRowLabel";
import { usePhraseLongPressActions } from "@/features/practice/hooks/usePhraseLongPressActions";
import { useTodayMenu } from "@/features/practice/hooks/useTodayMenu";
import { TodayDoneCard } from "./TodayDoneCard";
import type { PhraseEditRequest } from "@/features/practice/lib/phraseEdit";
import { playbackRateText, spokenPlaybackRate } from "@/features/practice/lib/resultText";
import type { PlaybackRate } from "@/shared/constants/playback";
import type { PracticePhrase, TodayGoalBpm } from "@/shared/types/models";

const FIRST_STEPS = ["YouTubeのURLを貼る", "A・Bで区間を囲んで保存", "翌日からワンタップで練習"];

const TODAY_PICK_REASONS: Record<Exclude<TodayMenuPriority, "graduated">, string> = {
  retry: "前回はうまくいかなかったフレーズ",
  stale: "前回は弾けたフレーズ",
  fresh: "まだ記録がありません",
};

type Props = {
  onStartPhrase: (phrase: PracticePhrase, startBpm: TodayGoalBpm, playbackRate: PlaybackRate) => void;
  /** 空状態でサンプル動画から練習を試すためのコールバック */
  onTryPreset: () => void;
  /** 空状態・全卒業時の主ボタンから動画追加シートを開くためのコールバック */
  onOpenAddVideo: () => void;
  /** 整理メニューで編集を選んだときに呼ぶ */
  onEditPhrase: (request: PhraseEditRequest) => void;
};

export function TodayPickCard({ onStartPhrase, onTryPreset, onOpenAddVideo, onEditPhrase }: Props) {
  const phrasesQuery = usePracticePhrases();
  const attemptsQuery = usePhraseAttempts();
  const { data: phrases } = phrasesQuery;
  const { data: attempts } = attemptsQuery;
  const organizePhrase = usePhraseLongPressActions(onEditPhrase);
  const menuItems = useTodayMenu();
  const todayPick = pickTodayPick(menuItems);
  const progress = useMemo(
    () => (todayPick ? summarizePhraseProgress(todayPick.phrase, todayPick.attempts) : undefined),
    [todayPick],
  );
  const isLoading = phrasesQuery.isLoading || attemptsQuery.isLoading;

  if (isLoading) {
    return (
      <Card style={{ height: 96, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </Card>
    );
  }

  if (phrases === undefined || attempts === undefined) {
    return (
      <ReadErrorCard
        onRetry={() => {
          void phrasesQuery.refetch();
          void attemptsQuery.refetch();
        }}
      />
    );
  }

  if (menuItems.length === 0) {
    return <FirstStepsCard onOpenAddVideo={onOpenAddVideo} onTryPreset={onTryPreset} />;
  }

  if (!todayPick || !progress) {
    const extra = pickExtraEntry(menuItems);
    if (extra) {
      return <TodayDoneCard onStartExtra={() => onStartPhrase(extra.phrase, extra.today.targetBeforeToday, extra.playbackRate)} />;
    }
    return (
      <Card style={{ gap: 12 }}>
        <Text style={{ fontSize: 15, fontWeight: "700", color: colors.onSurface }}>
          今日の1本は全て目標BPMに到達しました
        </Text>
        <Text style={{ fontSize: 13, color: colors.onSurfaceVariant }}>
          新しいフレーズを追加すると、また今日の1本が選ばれます
        </Text>
        <Button label="動画を追加" onPress={onOpenAddVideo} variant="primary" size="lg" icon="add" fullWidth />
      </Card>
    );
  }

  const { phrase, priority, playbackRate } = todayPick;
  const rangeWithHours = shouldShowHours(phrase.startSec, phrase.endSec);
  const { targetBeforeToday, reachedBeforeToday } = todayPick.today;
  const bpmToGoal = Math.max(0, phrase.targetBpm - targetBeforeToday);
  // pickTodayPickはgraduatedを選ばないため、ここでのpriorityは必ずTODAY_PICK_REASONSに存在する
  const reason = TODAY_PICK_REASONS[priority as Exclude<TodayMenuPriority, "graduated">];

  return (
    // 子のボタンを読み上げで個別に辿れるよう、カード全体はまとめず長押しだけを受ける
    <Pressable testID="today-pick-card" accessible={false} onLongPress={() => organizePhrase(phrase)}>
      <Card style={{ gap: 8 }}>
        <View
          accessible
          accessibilityLabel={`今日の1本。${reason}。目標まであと${bpmToGoal}BPM`}
          style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
        >
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: radius.pill,
              backgroundColor: colors.primaryFixed,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "800", color: colors.onPrimaryFixedVariant }}>
              今日の1本
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: fontSize.bodyXs, color: colors.onSurfaceVariant }} numberOfLines={2}>
              {reason}
            </Text>
            <Text style={{ fontSize: fontSize.bodyXs, fontWeight: "700", color: colors.onSurface }}>
              目標まであと{bpmToGoal}BPM
            </Text>
          </View>
        </View>

        <View
          accessible
          accessibilityLabel={`${phrase.name}、${phrase.videoTitle}、${formatSpokenDuration(phrase.startSec)}から${formatSpokenDuration(phrase.endSec)}${playbackRate === 1 ? "" : `、${spokenPlaybackRate(playbackRate)}`}`}
        >
          <Text
            testID="today-pick-phrase-name"
            style={{ fontSize: fontSize.headingLg, fontWeight: "800", color: colors.onSurface }}
            numberOfLines={1}
          >
            {phrase.name}
          </Text>
          <View style={{ flexDirection: "row", gap: 4 }}>
            <Text style={{ flexShrink: 1, fontSize: 13, color: colors.onSurfaceVariant }} numberOfLines={1}>
              {phrase.videoTitle}
            </Text>
            <Text style={{ fontSize: 13, color: colors.onSurfaceVariant }}>・</Text>
            <Text style={{ fontSize: 13, color: colors.onSurfaceVariant, fontVariant: ["tabular-nums"] }}>
              {formatDuration(phrase.startSec, { withHours: rangeWithHours })}-{formatDuration(phrase.endSec, { withHours: rangeWithHours })}
              {playbackRate === 1 ? "" : `・${playbackRateText(playbackRate)}`}
            </Text>
          </View>
        </View>

        <View
          testID="today-pick-bpm-row"
          accessible
          accessibilityLabel={`前回${reachedBeforeToday}BPM、今日の目標${targetBeforeToday}BPM`}
          style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
        >
          <View>
            <Text style={{ ...textStyles.labelXs, color: colors.onSurfaceVariant }}>前回</Text>
            <Text
              maxFontSizeMultiplier={NUMERIC_MAX_FONT_SIZE_MULTIPLIER}
              style={{
                fontSize: 24,
                fontWeight: "800",
                color: colors.onSurface,
                fontVariant: ["tabular-nums"],
              }}
            >
              {reachedBeforeToday}
            </Text>
          </View>
          <Text
            maxFontSizeMultiplier={NUMERIC_MAX_FONT_SIZE_MULTIPLIER}
            style={{ fontSize: 18, color: colors.onSurfaceVariant }}
          >
            →
          </Text>
          <View testID="today-pick-target-bpm" style={{ flexShrink: 1 }}>
            <Text style={{ ...textStyles.labelXs, fontWeight: "700", color: colors.primary }}>今日の目標</Text>
            <Text
              maxFontSizeMultiplier={NUMERIC_MAX_FONT_SIZE_MULTIPLIER}
              style={{
                fontSize: 32,
                fontWeight: "800",
                color: colors.primary,
                fontVariant: ["tabular-nums"],
              }}
            >
              {targetBeforeToday} BPM
            </Text>
          </View>
        </View>

        <View testID="today-pick-progress-row" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={{ ...textStyles.labelXs, color: colors.onSurfaceVariant }} numberOfLines={1}>
              開始 {progress.startBpm}
            </Text>
          </View>
          <ProgressBar
            ratio={progress.progressRatio}
            accessibilityLabel={`${phrase.name}の進捗、開始${progress.startBpm}から目標${progress.targetBpm}のうち現在${progress.currentBpm}`}
            style={{ flex: 1 }}
          />
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={{ ...textStyles.labelXs, color: colors.onSurfaceVariant }} numberOfLines={1}>
              卒業 {progress.targetBpm}
            </Text>
          </View>
        </View>

        <Button
          label="この1本から始める"
          onPress={() => onStartPhrase(phrase, targetBeforeToday, playbackRate)}
          onLongPress={() => organizePhrase(phrase)}
          accessibilityHint={PHRASE_ROW_HINT}
          {...phraseRowAccessibilityActionProps((action) => organizePhrase(phrase, action))}
          variant="primary"
          size="lg"
          icon="play_arrow"
          fullWidth
        />
      </Card>
    </Pressable>
  );
}

type FirstStepsCardProps = {
  onOpenAddVideo: () => void;
  onTryPreset: () => void;
};

function FirstStepsCard({ onOpenAddVideo, onTryPreset }: FirstStepsCardProps) {
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}>はじめに</Text>
        <Text style={{ fontSize: 17, fontWeight: "800", color: colors.onSurface }}>
          練習したいフレーズを登録しよう
        </Text>
      </View>
      <View style={{ gap: 6 }}>
        {FIRST_STEPS.map((step, index) => (
          <View key={step} style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
            <View
              testID={`first-step-number-${index + 1}`}
              style={{
                minWidth: 20,
                minHeight: 20,
                paddingHorizontal: 4,
                borderRadius: radius.pill,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.primaryFixed,
              }}
            >
              <Text
                maxFontSizeMultiplier={1.3}
                style={{ ...textStyles.labelXs, fontWeight: "800", color: colors.onPrimaryFixedVariant }}
              >
                {index + 1}
              </Text>
            </View>
            <Text style={{ flex: 1, fontSize: 13, lineHeight: 20, color: colors.onSurfaceVariant }}>
              {step}
            </Text>
          </View>
        ))}
      </View>
      <Button
        label="YouTubeの動画を追加"
        onPress={onOpenAddVideo}
        variant="primary"
        size="lg"
        icon="add"
        fullWidth
      />
      <Button label="サンプル動画で試す" onPress={onTryPreset} variant="ghost" size="sm" fullWidth />
    </Card>
  );
}
