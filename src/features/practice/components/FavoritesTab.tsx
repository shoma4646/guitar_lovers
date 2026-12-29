/**
 * お気に入りタブ（Stitch modern_5 風）
 *
 * - サムネ画像（YouTube mqdefault）+ 曲名 + サブ情報 + 星アイコン
 * - お気に入りを先に出し、最近見た動画はお気に入り以外を3件まで（残りはシート）
 * - お気に入りから外した直後は「元に戻す」付きの知らせを出し、元の位置へ戻せる
 */

import { useCallback, useMemo, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  Image,
  ActivityIndicator,
  AccessibilityInfo,
  Alert,
  StyleSheet,
  type AccessibilityActionEvent,
} from "react-native";
import { randomUUID } from "expo-crypto";
import { Button } from "@/shared/components/atoms/Button";
import { Icon } from "@/shared/components/atoms/Icon";
import { SectionLabel } from "@/shared/components/atoms/SectionLabel";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { ReadErrorCard } from "@/shared/components/molecules/ReadErrorCard";
import { UndoToast } from "@/shared/components/molecules/UndoToast";
import { readStatus, refetchAll } from "@/shared/lib/readFailure";
import { colors, radius, shadows } from "@/shared/theme";
import type { FavoriteVideo, RecentVideo } from "@/shared/types/models";
import { usePracticeStore } from "@/stores/practice";
import { useFavoriteVideos } from "@/features/practice/api/useFavoriteVideos";
import { useEditRecentVideos } from "@/features/practice/api/useEditRecentVideos";
import { useRecentVideos } from "@/features/practice/api/useRecentVideos";
import { useToggleFavoriteVideo } from "@/features/practice/api/useToggleFavoriteVideo";
import { useConfirmPhraseSwitch } from "@/features/practice/hooks/useConfirmPhraseSwitch";
import { formatRelativeVideoDate } from "@/features/practice/lib/relativeVideoDate";
import { youtubeThumbnail } from "@/features/practice/lib/youtubeThumbnail";
import { useVideoCardMetrics } from "@/features/practice/hooks/useVideoCardMetrics";
import { usePracticeDay } from "@/shared/hooks/usePracticeDay";
import { useRunAfterDismiss } from "@/shared/hooks/useRunAfterDismiss";
import { useUndoExpiry } from "@/shared/hooks/useUndoExpiry";
import { practiceDayToDate } from "@/shared/lib/practiceDay";

/** 最近見た動画を、シートを開かずに出す件数 */
const VISIBLE_RECENTS = 3;

const TOGGLE_FAVORITE_ACTION = "toggleFavorite";

const REMOVE_RECENT_ACTION = "removeRecent";

/** カードの読み上げ用カスタムアクション（お気に入りの追加・削除、履歴からの削除） */
function cardActions(isFav: boolean, canRemove: boolean) {
  return [
    { name: TOGGLE_FAVORITE_ACTION, label: isFav ? "お気に入りから削除" : "お気に入りに追加" },
    ...(canRemove ? [{ name: REMOVE_RECENT_ACTION, label: "履歴から消す" }] : []),
  ];
}

/** 選ばれたカードのカスタムアクションに応じた操作を呼ぶ */
function onCardAction(onToggle: () => void, onRemove: (() => void) | undefined) {
  return (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === TOGGLE_FAVORITE_ACTION) onToggle();
    if (event.nativeEvent.actionName === REMOVE_RECENT_ACTION) onRemove?.();
  };
}

/** 取り消しを受け付けている、直前に消した動画 */
type Removed =
  | { from: "favorites"; video: FavoriteVideo; index: number }
  | { from: "recents"; video: RecentVideo };

function removedMessage({ from, video }: Removed): string {
  return from === "favorites"
    ? `「${video.title}」をお気に入りから外しました`
    : `「${video.title}」を履歴から消しました`;
}

export function FavoritesTab() {
  const favoritesQuery = useFavoriteVideos();
  const recentsQuery = useRecentVideos();
  const { data: favorites = [] } = favoritesQuery;
  const { data: recents = [] } = recentsQuery;
  const loadVideo = usePracticeStore((s) => s.loadVideo);
  const { mutate: toggleFavorite } = useToggleFavoriteVideo();
  const confirmSwitch = useConfirmPhraseSwitch();
  const practiceDay = usePracticeDay();
  const today = useMemo(() => practiceDayToDate(practiceDay), [practiceDay]);
  const { mutate: editRecents } = useEditRecentVideos();
  const [removed, setRemoved] = useState<Removed | null>(null);

  const clearRemoved = useCallback(() => setRemoved(null), []);
  useUndoExpiry(removed, clearRemoved);

  const removeFavorite = useCallback(
    (videoId: string) => {
      const index = favorites.findIndex((f) => f.videoId === videoId);
      if (index === -1) return;
      toggleFavorite({ type: "remove", videoId });
      setRemoved({ from: "favorites", video: favorites[index], index });
    },
    [favorites, toggleFavorite],
  );

  const undoRemove = useCallback(() => {
    if (!removed) return;
    if (removed.from === "favorites") {
      toggleFavorite({ type: "add", video: removed.video, index: removed.index });
    } else {
      editRecents({ type: "restore", video: removed.video });
    }
    setRemoved(null);
  }, [removed, toggleFavorite, editRecents]);

  const removeRecent = (video: RecentVideo) => {
    editRecents({ type: "remove", videoId: video.videoId });
    setRemoved({ from: "recents", video });
  };

  const confirmClearRecents = () =>
    Alert.alert("最近見た動画の履歴を消しますか？", "お気に入りとフレーズは残ります。元に戻せません。", [
      { text: "キャンセル", style: "cancel" },
      {
        text: "履歴を消す",
        style: "destructive",
        onPress: () => {
          editRecents({ type: "clear" });
          // 消した後に1件だけ戻せると、消したはずの履歴が残る
          setRemoved((current) => (current?.from === "recents" ? null : current));
        },
      },
    ]);

  const addFavorite = useCallback(
    (video: RecentVideo) =>
      toggleFavorite(
        {
          type: "add",
          video: {
            id: randomUUID(),
            videoId: video.videoId,
            title: video.title,
            addedAt: new Date().toISOString(),
          },
        },
        { onSuccess: () => AccessibilityInfo.announceForAccessibility("お気に入りに追加しました") },
      ),
    [toggleFavorite],
  );

  const handlePlay = useCallback(
    (video: Pick<RecentVideo, "videoId" | "title">) => {
      confirmSwitch(() => {
        loadVideo(video.videoId, video.title);
      });
    },
    [confirmSwitch, loadVideo],
  );

  // お気に入りの動画は上の区画に出ているため、最近見た動画には重ねて出さない
  const otherRecents = recents.filter((video) => !favorites.some((f) => f.videoId === video.videoId));
  const [showAllRecents, setShowAllRecents] = useState(false);
  const { schedule: runAfterRecentsDismissed, flush: flushAfterRecentsDismissed } = useRunAfterDismiss();
  const renderRecent = (video: RecentVideo) => (
    <VideoCard
      key={video.videoId}
      title={video.title}
      videoId={video.videoId}
      dateLabel={formatRelativeVideoDate(video.lastWatchedAt, today)}
      isFavorite={false}
      onPress={() => {
        if (!showAllRecents) {
          handlePlay(video);
          return;
        }
        runAfterRecentsDismissed(() => handlePlay(video));
        setShowAllRecents(false);
      }}
      onToggleFavorite={() => {
        addFavorite(video);
        if (otherRecents.length === 1) setShowAllRecents(false);
      }}
      onRemove={() => {
        removeRecent(video);
        if (otherRecents.length === 1) setShowAllRecents(false);
      }}
    />
  );

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <SectionLabel style={styles.sectionLabel}>お気に入り</SectionLabel>
        <View style={{ gap: 16 }}>
          {readStatus(favoritesQuery) === "error" ? (
            <ReadErrorCard title="お気に入りを読み込めませんでした" onRetry={() => refetchAll(favoritesQuery)} />
          ) : readStatus(favoritesQuery) === "pending" ? (
            <SectionLoading testID="favorites-loading" />
          ) : favorites.length === 0 ? (
            <Text className="text-on-surface-variant text-body-md text-center py-2xl">
              最近見た動画の☆を押すとここに追加されます
            </Text>
          ) : (
            favorites.map((video) => (
              <VideoCard
                key={video.videoId}
                title={video.title}
                videoId={video.videoId}
                dateLabel={formatRelativeVideoDate(video.addedAt, today)}
                isFavorite
                onPress={() => handlePlay(video)}
                onToggleFavorite={() => removeFavorite(video.videoId)}
              />
            ))
          )}
        </View>

        <SectionLabel style={[styles.sectionLabel, styles.sectionLabelBelow]}>最近見た動画</SectionLabel>
        <View style={{ gap: 16 }}>
          {readStatus(recentsQuery) === "error" ? (
            <ReadErrorCard title="最近見た動画を読み込めませんでした" onRetry={() => refetchAll(recentsQuery)} />
          ) : readStatus(recentsQuery) === "pending" ? (
            <SectionLoading testID="recents-loading" />
          ) : otherRecents.length === 0 ? (
            <Text className="text-on-surface-variant text-body-md text-center py-2xl">
              {recents.length === 0
                ? "最近視聴した動画はありません"
                : "最近見た動画は、すべてお気に入りに入っています"}
            </Text>
          ) : (
            otherRecents.slice(0, VISIBLE_RECENTS).map(renderRecent)
          )}
          {recents.length > 0 && (
            <View style={styles.recentActions}>
              {otherRecents.length > VISIBLE_RECENTS && (
                <Button
                  label="もっと見る"
                  accessibilityLabel={`最近見た動画をもっと見る。全${otherRecents.length}件`}
                  variant="ghost"
                  onPress={() => setShowAllRecents(true)}
                />
              )}
              <Button
                label="履歴を消す"
                accessibilityLabel="最近見た動画の履歴を消す"
                variant="ghost"
                onPress={confirmClearRecents}
              />
            </View>
          )}
        </View>
      </ScrollView>
      {removed && !showAllRecents ? (
        <UndoToast message={removedMessage(removed)} onUndo={undoRemove} style={styles.toast} />
      ) : null}
      <BottomSheet
        visible={showAllRecents}
        onClose={() => setShowAllRecents(false)}
        onDismissed={flushAfterRecentsDismissed}
        title="最近見た動画"
        footer={removed ? <UndoToast message={removedMessage(removed)} onUndo={undoRemove} /> : null}
      >
        <View style={{ gap: 16, paddingVertical: 8 }}>{otherRecents.map(renderRecent)}</View>
      </BottomSheet>
    </View>
  );
}

type VideoCardProps = {
  title: string;
  videoId: string;
  dateLabel: string;
  isFavorite: boolean;
  onPress: () => void;
  onToggleFavorite: () => void;
  /** 一覧から消す操作。渡すと長押しと読み上げの操作で使える */
  onRemove?: () => void;
};

function VideoCard({ title, videoId, dateLabel, isFavorite, onPress, onToggleFavorite, onRemove }: VideoCardProps) {
  const metrics = useVideoCardMetrics();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onRemove}
      className="bg-surface-container-lowest active:opacity-90"
      style={[styles.songCard, metrics.card, shadowStyle]}
      accessibilityRole="button"
      accessibilityLabel={`${title}を再生、${dateLabel}`}
      accessibilityHint={onRemove && "長押しで履歴から消す"}
      accessibilityActions={cardActions(isFavorite, onRemove !== undefined)}
      onAccessibilityAction={onCardAction(onToggleFavorite, onRemove)}
    >
      <Image
        source={{ uri: youtubeThumbnail(videoId) }}
        resizeMode="cover"
        style={[styles.thumb, metrics.thumb]}
      />
      <View className="flex-1 min-w-0 pr-3xl">
        <Text className="text-on-surface" style={metrics.title} numberOfLines={2}>
          {title}
        </Text>
        <Text
          className="text-label-sm mt-1"
          style={{ color: colors.onSurfaceVariant, fontWeight: "600" }}
          numberOfLines={1}
        >
          {dateLabel}
        </Text>
      </View>
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          onToggleFavorite();
        }}
        className="active:opacity-70"
        style={styles.starPosition}
        accessibilityRole="button"
        accessibilityLabel={isFavorite ? "お気に入りから削除" : "お気に入りに追加"}
      >
        <Icon
          name={isFavorite ? "star" : "star_outline"}
          size={22}
          color={isFavorite ? colors.primary : colors.outline}
        />
      </Pressable>
    </Pressable>
  );
}

/** 一覧を読み込んでいる間、空状態の文言と同じ余白で出す読み込み表示 */
function SectionLoading({ testID }: { testID: string }) {
  return (
    <View testID={testID} className="py-2xl items-center" accessible accessibilityLabel="読み込み中">
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

const shadowStyle = {
  ...shadows.layered,
};

const styles = StyleSheet.create({
  scrollContent: {
    paddingBottom: 32,
  },
  sectionLabel: {
    marginBottom: 12,
  },
  sectionLabelBelow: {
    marginTop: 32,
  },
  songCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.xl,
    position: "relative",
  },
  thumb: {
    borderRadius: 12,
    backgroundColor: colors.surfaceContainer,
  },
  recentActions: {
    flexDirection: "row",
    justifyContent: "center",
    flexWrap: "wrap",
  },
  toast: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 16,
  },
  starPosition: {
    position: "absolute",
    top: 1,
    right: 1,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
