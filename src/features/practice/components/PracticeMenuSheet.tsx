/**
 * 練習の道具シート（メトロノーム・タイマー・今日のメニュー・ブックマーク）
 *
 * 動画読み込み前はPracticeScreenのヘッダーから、読み込み後はPracticeTabのヘッダーから、
 * どちらも同じシートを開く（開閉状態はusePracticeStoreのtoolsSheetOpenで一元管理）。
 * メトロノームはPracticeTab側のuseMetronomeSettingsの状態をpropsで受け取るだけで、
 * ここで音出しロジックは持たない。
 */

import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { ReadErrorCard } from "@/shared/components/molecules/ReadErrorCard";
import { UndoToast } from "@/shared/components/molecules/UndoToast";
import { readStatus, refetchAll } from "@/shared/lib/readFailure";
import { Button } from "@/shared/components/atoms/Button";
import { RoundToggleButton } from "@/shared/components/atoms/RoundToggleButton";
import { SegmentedControl } from "@/shared/components/atoms/SegmentedControl";
import { Toggle } from "@/shared/components/atoms/Toggle";
import { SectionLabel } from "@/shared/components/atoms/SectionLabel";
import { IconButton } from "@/shared/components/atoms/IconButton";
import { Icon } from "@/shared/components/atoms/Icon";
import { Divider } from "@/shared/components/atoms/Divider";
import { colors, radius } from "@/shared/theme";
import { usePracticePhrases } from "@/features/practice/api/usePracticePhrases";
import { usePhraseAttempts } from "@/features/practice/api/usePhraseAttempts";
import type { TodayMenuEntry } from "@/features/practice/lib/progression";
import { useTodayMenu } from "@/features/practice/hooks/useTodayMenu";
import { usePracticeTimerSeconds } from "@/features/practice/hooks/usePracticeTimerSeconds";
import { usePhraseLongPressActions } from "@/features/practice/hooks/usePhraseLongPressActions";
import { formatDuration, formatSpokenDuration, shouldShowHours } from "@/features/practice/lib/formatters";
import { TapTempoButton } from "./TapTempoButton";
import { MetronomeControls } from "./MetronomeControls";
import { PhraseMenuRow, needsLeadingIcon } from "./PhraseMenuRow";
import { PracticeTimerText } from "./PracticeTimerText";
import type { PhraseEditRequest } from "@/features/practice/lib/phraseEdit";
import { LOOP_GAP_SECONDS, type PracticeSettings } from "@/shared/lib/schemas/practiceSettings";
import type { BeatsPerBar } from "@/shared/constants/meter";
import { clampBpm } from "@/shared/constants/bpm";
import type { PlaybackRate } from "@/shared/constants/playback";
import type { Bookmark, PracticePhrase, TodayGoalBpm } from "@/shared/types/models";

type Props = {
  visible: boolean;
  onClose: () => void;
  activePhraseId: string | null;
  onSelectPhrase: (phrase: PracticePhrase, startBpm: TodayGoalBpm, playbackRate: PlaybackRate) => void;
  /** 整理メニューで編集を選んだときに呼ぶ */
  onEditPhrase: (request: PhraseEditRequest) => void;
  metronomeBpm: number;
  metronomeEnabled: boolean;
  metronomeBeatsPerBar: BeatsPerBar;
  onChangeMetronomeBeatsPerBar: (beatsPerBar: BeatsPerBar) => void;
  /** 叩いて測ったテンポ（BPM。丸めていない）が出たとき */
  onTapTempo: (bpm: number) => void;
  onStepMetronomeBpm: (delta: number) => void;
  onToggleMetronome: () => void;
  practiceSettings: PracticeSettings;
  onChangePracticeSettings: (patch: Partial<PracticeSettings>) => void;
  isTimerRunning: boolean;
  onToggleTimer: () => void;
  onSaveSession: () => void;
  /** 練習セッションの保存中か。保存中は「記録」を押せなくする */
  isSavingSession: boolean;
  /** 動画が読み込まれているか。ブックマーク・動画を閉じる、の表示可否を切り替える */
  hasVideo: boolean;
  bookmarks: Bookmark[];
  /** 読み込み中の動画の長さ（秒）。1時間以上ならブックマークの位置を時の桁付きで揃えて表示する */
  videoDuration: number;
  onAddBookmark: () => void;
  onRemoveBookmark: (id: string) => void;
  /** 直前に削除し、まだ元に戻せるブックマーク。あれば一覧の下に取り消し表示を出す */
  removedBookmark?: Bookmark | null;
  onUndoRemoveBookmark?: () => void;
  /** ブックマークの位置（秒）へ動画を移動する */
  onSeekBookmark: (time: number) => void;
  onOpenAddVideo: () => void;
  onCloseVideo: () => void;
  /** シートが閉じ終わった後に呼ぶ */
  onDismissed?: () => void;
};

const LOOP_GAP_ITEMS = LOOP_GAP_SECONDS.map((seconds) => ({
  value: String(seconds),
  label: seconds === 0 ? "なし" : `${seconds}秒`,
}));

export function PracticeMenuSheet({
  visible,
  onClose,
  activePhraseId,
  onSelectPhrase,
  onEditPhrase,
  metronomeBpm,
  metronomeEnabled,
  metronomeBeatsPerBar,
  onChangeMetronomeBeatsPerBar,
  onTapTempo,
  onStepMetronomeBpm,
  onToggleMetronome,
  practiceSettings,
  onChangePracticeSettings,
  isTimerRunning,
  onToggleTimer,
  onSaveSession,
  isSavingSession,
  hasVideo,
  bookmarks,
  videoDuration,
  onAddBookmark,
  onRemoveBookmark,
  removedBookmark = null,
  onUndoRemoveBookmark,
  onSeekBookmark,
  onOpenAddVideo,
  onCloseVideo,
  onDismissed,
}: Props) {
  const phrasesQuery = usePracticePhrases();
  const attemptsQuery = usePhraseAttempts();
  const handleLongPress = usePhraseLongPressActions(onEditPhrase);
  const bookmarksWithHours = shouldShowHours(videoDuration, ...bookmarks.map((bm) => bm.time));
  const bookmarkTime = (time: number) => formatDuration(time, { withHours: bookmarksWithHours });
  const bookmarkName = (bm: Bookmark) => bm.label ?? bookmarkTime(bm.time);
  const bookmarkSpokenName = (bm: Bookmark) => bm.label ?? formatSpokenDuration(bm.time);
  const status = readStatus(phrasesQuery, attemptsQuery);

  const menuItems = useTodayMenu({ enabled: visible });
  const hasLeadingIcon = menuItems.some((entry) => needsLeadingIcon(entry, entry.phrase.id === activePhraseId));

  const todayItems = menuItems.filter((entry) => entry.isInTodaySet);
  const extraItems = menuItems.filter((entry) => !entry.isInTodaySet && entry.priority !== "graduated");
  const graduatedItems = menuItems.filter((entry) => !entry.isInTodaySet && entry.priority === "graduated");
  const renderRow = (entry: TodayMenuEntry, index: number) => (
    <PhraseMenuRow
      key={entry.phrase.id}
      entry={entry}
      isFirst={index === 0}
      active={entry.phrase.id === activePhraseId}
      reserveLeadingSlot={hasLeadingIcon}
      onPress={() => {
        onSelectPhrase(entry.phrase, entry.today.targetBeforeToday, entry.playbackRate);
        onClose();
      }}
      onLongPress={() => handleLongPress(entry.phrase)}
      onOrganize={(action) => handleLongPress(entry.phrase, action)}
    />
  );

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      scrollable={false}
      title="メニューと道具"
      onDismissed={onDismissed}
    >
      <ScrollView
        testID="practice-menu-scroll"
        showsVerticalScrollIndicator={false}
        style={{ flexShrink: 1 }}
      >
        <View style={{ paddingBottom: 8, gap: 12 }}>
          <View style={{ gap: 4 }}>
            <SectionLabel>メトロノーム</SectionLabel>
            <MetronomeControls
              bpm={metronomeBpm}
              enabled={metronomeEnabled}
              beatsPerBar={metronomeBeatsPerBar}
              onChangeBeatsPerBar={onChangeMetronomeBeatsPerBar}
              onStepBpm={onStepMetronomeBpm}
              onToggleEnabled={onToggleMetronome}
            />
            <TapTempoButton onTempo={onTapTempo} announcement={(bpm) => `${clampBpm(Math.round(bpm))} BPM`} />
          </View>

          <Divider />

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View>
              <SectionLabel>練習タイマー</SectionLabel>
              <PracticeTimerText
                style={{ fontSize: 28, fontWeight: "800", color: colors.onSurface, fontVariant: ["tabular-nums"] }}
              />
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <RoundToggleButton
                name={isTimerRunning ? "pause" : "play_arrow"}
                active={isTimerRunning}
                accessibilityRole="button"
                accessibilityLabel={isTimerRunning ? "タイマーを一時停止" : "タイマーを計測開始"}
                onPress={onToggleTimer}
              />
              <TimerSaveButton onPress={onSaveSession} isSaving={isSavingSession} />
            </View>
          </View>

          <Divider />

          <View>
            <SectionLabel style={{ marginBottom: 4 }}>今日のメニュー</SectionLabel>
            {status === "error" ? (
              <ReadErrorCard
                title="フレーズを読み込めませんでした"
                onRetry={() => refetchAll(phrasesQuery, attemptsQuery)}
              />
            ) : status === "pending" ? (
              <View
                testID="practice-menu-loading"
                accessible
                accessibilityLabel="読み込み中"
                style={{ paddingVertical: 12, alignItems: "center" }}
              >
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : menuItems.length === 0 ? (
              <Text style={{ fontSize: 13, color: colors.onSurfaceVariant, paddingVertical: 12 }}>
                保存したフレーズはまだありません
              </Text>
            ) : (
              <>
                {todayItems.map(renderRow)}
                {extraItems.length > 0 && (
                  <>
                    <SectionLabel style={{ marginTop: 12, marginBottom: 4 }}>ほかのフレーズ</SectionLabel>
                    {extraItems.map(renderRow)}
                  </>
                )}
                {graduatedItems.length > 0 && (
                  <>
                    <SectionLabel style={{ marginTop: 12, marginBottom: 4 }}>卒業済み</SectionLabel>
                    {graduatedItems.map(renderRow)}
                  </>
                )}
              </>
            )}
          </View>

          <Divider />

          <View style={{ gap: 8 }}>
            <SectionLabel>ABループ</SectionLabel>
            <Text style={{ fontSize: 13, color: colors.onSurface }}>1周ごとの休み</Text>
            <SegmentedControl
              role="radio"
              accessibilityLabel="1周ごとの休み"
              items={LOOP_GAP_ITEMS}
              value={String(practiceSettings.loopGapSec)}
              onChange={(value) => {
                const loopGapSec = LOOP_GAP_SECONDS.find((seconds) => String(seconds) === value);
                if (loopGapSec !== undefined) onChangePracticeSettings({ loopGapSec });
              }}
            />
            <View style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Text style={{ flex: 1, fontSize: 13, color: colors.onSurface }}>1周弾いたら回数を1増やす</Text>
              <Toggle
                value={practiceSettings.countsLoops}
                onValueChange={(countsLoops) => onChangePracticeSettings({ countsLoops })}
                accessibilityLabel="1周弾いたら回数を1増やす"
              />
            </View>
          </View>

          {hasVideo && (
            <>
              <Divider />

              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <SectionLabel>ブックマーク（{bookmarks.length}件）</SectionLabel>
                  <IconButton name="add" accessibilityLabel="ブックマークを追加" onPress={onAddBookmark} color={colors.primary} />
                </View>
                {bookmarks.length === 0 ? (
                  <Text style={{ fontSize: 13, color: colors.onSurfaceVariant }}>ブックマークはありません</Text>
                ) : (
                  bookmarks.map((bm) => (
                    <View
                      key={bm.id}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        paddingRight: 12,
                        borderRadius: radius.sm,
                        backgroundColor: colors.surfaceContainerLow,
                      }}
                    >
                      <Pressable
                        onPress={() => {
                          onSeekBookmark(bm.time);
                          onClose();
                        }}
                        style={{
                          flex: 1,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 12,
                          height: 44,
                          paddingHorizontal: 12,
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`${bookmarkSpokenName(bm)}、${formatSpokenDuration(bm.time)}へ移動`}
                      >
                        <Icon name="bookmark" size={16} color={colors.primary} />
                        <Text style={{ flex: 1, fontSize: 14, color: colors.onSurface }} numberOfLines={1}>
                          {bm.label ?? formatDuration(bm.time, { withHours: bookmarksWithHours })}
                        </Text>
                        <Text style={{ fontSize: 12, color: colors.onSurfaceVariant, fontVariant: ["tabular-nums"] }}>
                          {formatDuration(bm.time, { withHours: bookmarksWithHours })}
                        </Text>
                      </Pressable>
                      <IconButton
                        name="close"
                        size={16}
                        accessibilityLabel={`${bookmarkSpokenName(bm)}（${formatSpokenDuration(bm.time)}）を削除`}
                        onPress={() => onRemoveBookmark(bm.id)}
                      />
                    </View>
                  ))
                )}
                {removedBookmark && onUndoRemoveBookmark ? (
                  <UndoToast
                    message={`${bookmarkName(removedBookmark)}を削除しました`}
                    onUndo={onUndoRemoveBookmark}
                  />
                ) : null}
              </View>
            </>
          )}

          <Divider />

          <Button label="別の動画を開く" onPress={onOpenAddVideo} variant="outline" fullWidth icon="add" />
          {hasVideo && (
            <Button label="動画を閉じる" onPress={onCloseVideo} variant="ghost" fullWidth icon="close" />
          )}
        </View>
      </ScrollView>
    </BottomSheet>
  );
}

/** 計測した時間の記録ボタン。1秒ごとの描き直しをこの部品だけに留める */
function TimerSaveButton({ onPress, isSaving }: { onPress: () => void; isSaving: boolean }) {
  const { seconds } = usePracticeTimerSeconds();

  return (
    <Button label="記録" onPress={onPress} variant="tonal" size="sm" disabled={isSaving || seconds <= 0} />
  );
}
