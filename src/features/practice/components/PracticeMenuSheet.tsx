/**
 * 練習の道具シート（メトロノーム・タイマー・今日のメニュー・ブックマーク）
 *
 * 動画読み込み前はPracticeScreenのヘッダーから、読み込み後はPracticeTabのヘッダーから、
 * どちらも同じシートを開く（開閉状態はusePracticeStoreのtoolsSheetOpenで一元管理）。
 * メトロノームはPracticeTab側のuseMetronomeEngineの状態をpropsで受け取るだけで、
 * ここで音出しロジックは持たない。
 */

import { useMemo } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { ReadErrorCard } from "@/shared/components/molecules/ReadErrorCard";
import { UndoToast } from "@/shared/components/molecules/UndoToast";
import { readStatus, refetchAll } from "@/shared/lib/readFailure";
import { Button } from "@/shared/components/atoms/Button";
import { IconButton } from "@/shared/components/atoms/IconButton";
import { Icon } from "@/shared/components/atoms/Icon";
import { Divider } from "@/shared/components/atoms/Divider";
import { colors, radius } from "@/shared/theme";
import { usePracticePhrases } from "@/features/practice/api/usePracticePhrases";
import { usePhraseAttempts } from "@/features/practice/api/usePhraseAttempts";
import { buildTodayMenu } from "@/features/practice/lib/progression";
import { usePhraseLongPressActions } from "@/features/practice/hooks/usePhraseLongPressActions";
import { formatDuration, shouldShowHours } from "@/features/practice/lib/formatters";
import { useLocalDay } from "@/shared/hooks/useLocalDay";
import { localDayToDate } from "@/shared/lib/localDay";
import { MetronomeControls } from "./MetronomeControls";
import { PhraseMenuRow, needsLeadingIcon } from "./PhraseMenuRow";
import type { Bookmark, PracticePhrase } from "@/shared/types/models";

type Props = {
  visible: boolean;
  onClose: () => void;
  activePhraseId: string | null;
  onSelectPhrase: (phrase: PracticePhrase, startBpm: number) => void;
  metronomeBpm: number;
  metronomeEnabled: boolean;
  metronomeBeatsPerBar: number;
  onStepMetronomeBpm: (delta: number) => void;
  onToggleMetronome: () => void;
  displaySeconds: number;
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

export function PracticeMenuSheet({
  visible,
  onClose,
  activePhraseId,
  onSelectPhrase,
  metronomeBpm,
  metronomeEnabled,
  metronomeBeatsPerBar,
  onStepMetronomeBpm,
  onToggleMetronome,
  displaySeconds,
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
  const { data: phrases } = phrasesQuery;
  const { data: attempts } = attemptsQuery;
  const handleLongPress = usePhraseLongPressActions();
  const bookmarksWithHours = shouldShowHours(videoDuration, ...bookmarks.map((bm) => bm.time));
  const bookmarkTime = (time: number) => formatDuration(time, { withHours: bookmarksWithHours });
  const bookmarkName = (bm: Bookmark) => bm.label ?? bookmarkTime(bm.time);
  const status = readStatus(phrasesQuery, attemptsQuery);

  const localDay = useLocalDay();
  const menuItems = useMemo(
    () => (visible ? buildTodayMenu(phrases ?? [], attempts ?? [], localDayToDate(localDay)) : []),
    [visible, phrases, attempts, localDay],
  );
  const hasLeadingIcon = menuItems.some((entry) => needsLeadingIcon(entry, entry.phrase.id === activePhraseId));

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
            <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700", color: colors.onSurfaceVariant }}>
              メトロノーム
            </Text>
            <MetronomeControls
              bpm={metronomeBpm}
              enabled={metronomeEnabled}
              beatsPerBar={metronomeBeatsPerBar}
              onStepBpm={onStepMetronomeBpm}
              onToggleEnabled={onToggleMetronome}
            />
          </View>

          <Divider />

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View>
              <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700", color: colors.onSurfaceVariant }}>
                練習タイマー
              </Text>
              <Text
                style={{ fontSize: 28, fontWeight: "800", color: colors.onSurface, fontVariant: ["tabular-nums"] }}
              >
                {formatDuration(displaySeconds)}
              </Text>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <IconButton
                name={isTimerRunning ? "pause" : "play_arrow"}
                accessibilityLabel={isTimerRunning ? "タイマーを一時停止" : "タイマーを計測開始"}
                onPress={onToggleTimer}
                color={colors.primary}
              />
              <Button label="記録" onPress={onSaveSession} variant="tonal" size="sm" disabled={isSavingSession} />
            </View>
          </View>

          <Divider />

          <View>
            <Text
              accessibilityRole="header"
              style={{ fontSize: 12, fontWeight: "700", color: colors.onSurfaceVariant, marginBottom: 4 }}
            >
              今日のメニュー
            </Text>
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
              menuItems.map((entry, index) => (
                <PhraseMenuRow
                  key={entry.phrase.id}
                  entry={entry}
                  currentBpm={entry.resolvedCurrentBpm}
                  isFirst={index === 0}
                  active={entry.phrase.id === activePhraseId}
                  reserveLeadingSlot={hasLeadingIcon}
                  onPress={() => {
                    onSelectPhrase(entry.phrase, entry.today.targetBeforeToday);
                    onClose();
                  }}
                  onLongPress={() => handleLongPress(entry.phrase)}
                  onOrganize={(action) => handleLongPress(entry.phrase, action)}
                />
              ))
            )}
          </View>

          {hasVideo && (
            <>
              <Divider />

              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700", color: colors.onSurfaceVariant }}>
                    ブックマーク（{bookmarks.length}件）
                  </Text>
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
                        accessibilityLabel={`${bm.label ?? formatDuration(bm.time, { withHours: bookmarksWithHours })}、${formatDuration(bm.time, { withHours: bookmarksWithHours })}へ移動`}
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
                        accessibilityLabel={`${bookmarkName(bm)}（${bookmarkTime(bm.time)}）を削除`}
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
