/**
 * お気に入りタブ（Stitch modern_5 風）
 *
 * - サムネ画像（YouTube mqdefault）+ 曲名 + サブ情報 + 星アイコン
 * - 最近視聴したセクション + お気に入りセクション
 * - お気に入りから外した直後は「元に戻す」付きの知らせを出し、元の位置へ戻せる
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AccessibilityInfo,
  View,
  Text,
  Pressable,
  ScrollView,
  Image,
  ActivityIndicator,
  StyleSheet,
  type AccessibilityActionEvent,
} from "react-native";
import { randomUUID } from "expo-crypto";
import { Icon } from "@/shared/components/atoms/Icon";
import { ReadErrorCard } from "@/shared/components/molecules/ReadErrorCard";
import { UndoToast } from "@/shared/components/molecules/UndoToast";
import { readStatus, refetchAll } from "@/shared/lib/readFailure";
import { colors, radius, shadows } from "@/shared/theme";
import type { FavoriteVideo, RecentVideo } from "@/shared/types/models";
import { usePracticeStore } from "@/stores/practice";
import { useFavoriteVideos } from "@/features/practice/api/useFavoriteVideos";
import { useRecentVideos } from "@/features/practice/api/useRecentVideos";
import { useToggleFavoriteVideo } from "@/features/practice/api/useToggleFavoriteVideo";
import { useConfirmPhraseSwitch } from "@/features/practice/hooks/useConfirmPhraseSwitch";
import { formatRelativeVideoDate } from "@/features/practice/lib/relativeVideoDate";
import { youtubeThumbnail } from "@/features/practice/lib/youtubeThumbnail";
import { useVideoCardMetrics } from "@/features/practice/hooks/useVideoCardMetrics";
import { useLocalDay } from "@/shared/hooks/useLocalDay";
import { useScreenReaderEnabled } from "@/shared/hooks/useScreenReaderEnabled";
import { localDayToDate } from "@/shared/lib/localDay";

const TOGGLE_FAVORITE_ACTION = "toggleFavorite";
/** 外したお気に入りを元に戻せる時間 */
const UNDO_DURATION_MS = 5000;

/** カードの読み上げ用カスタムアクション（お気に入りの追加・削除） */
function favoriteActions(isFav: boolean) {
  return [{ name: TOGGLE_FAVORITE_ACTION, label: isFav ? "お気に入りから削除" : "お気に入りに追加" }];
}

/** カードのカスタムアクションのうち、お気に入りの切り替えだけを onToggle へ渡す */
function onFavoriteAction(onToggle: () => void) {
  return (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === TOGGLE_FAVORITE_ACTION) onToggle();
  };
}

export function FavoritesTab() {
  const favoritesQuery = useFavoriteVideos();
  const recentsQuery = useRecentVideos();
  const { data: favorites = [] } = favoritesQuery;
  const { data: recents = [] } = recentsQuery;
  const loadVideo = usePracticeStore((s) => s.loadVideo);
  const { mutate: toggleFavorite } = useToggleFavoriteVideo();
  const metrics = useVideoCardMetrics();
  const confirmSwitch = useConfirmPhraseSwitch();
  const localDay = useLocalDay();
  const today = useMemo(() => localDayToDate(localDay), [localDay]);
  const [removed, setRemoved] = useState<{ video: FavoriteVideo; index: number } | null>(null);

  const screenReaderEnabled = useScreenReaderEnabled();

  // 読み上げ利用者はトーストまでフォーカスを運ぶ速さが人によって違うため、時間では消さない
  useEffect(() => {
    if (!removed || screenReaderEnabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void AccessibilityInfo.getRecommendedTimeoutMillis(UNDO_DURATION_MS).then((recommendedMs) => {
      if (cancelled) return;
      timer = setTimeout(() => setRemoved(null), Math.max(UNDO_DURATION_MS, recommendedMs));
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [removed, screenReaderEnabled]);

  const removeFavorite = useCallback(
    (videoId: string) => {
      const index = favorites.findIndex((f) => f.videoId === videoId);
      if (index === -1) return;
      toggleFavorite({ type: "remove", videoId });
      setRemoved({ video: favorites[index], index });
    },
    [favorites, toggleFavorite],
  );

  const undoRemove = useCallback(() => {
    if (!removed) return;
    toggleFavorite({ type: "add", video: removed.video, index: removed.index });
    setRemoved(null);
  }, [removed, toggleFavorite]);

  const handleToggleFavorite = useCallback(
    (video: RecentVideo) => {
      const isFav = favorites.some((f) => f.videoId === video.videoId);
      if (isFav) {
        removeFavorite(video.videoId);
      } else {
        toggleFavorite({
          type: "add",
          video: {
            id: randomUUID(),
            videoId: video.videoId,
            title: video.title,
            addedAt: new Date().toISOString(),
          },
        });
      }
    },
    [favorites, removeFavorite, toggleFavorite],
  );

  const handlePlayRecent = useCallback(
    (video: RecentVideo) => {
      confirmSwitch(() => {
        loadVideo(video.videoId, video.title);
      });
    },
    [confirmSwitch, loadVideo],
  );

  const handlePlayFavorite = useCallback(
    (video: FavoriteVideo) => {
      confirmSwitch(() => {
        loadVideo(video.videoId, video.title);
      });
    },
    [confirmSwitch, loadVideo],
  );

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* 最近の動画 */}
        <Text accessibilityRole="header" className="text-label-sm text-on-surface-variant mb-sm">
          最近見た動画
        </Text>
        <View style={{ gap: 16 }}>
          {readStatus(recentsQuery) === "error" ? (
            <ReadErrorCard title="最近見た動画を読み込めませんでした" onRetry={() => refetchAll(recentsQuery)} />
          ) : readStatus(recentsQuery) === "pending" ? (
            <SectionLoading testID="recents-loading" />
          ) : recents.length === 0 ? (
            <Text className="text-on-surface-variant text-body-md text-center py-lg">
              最近視聴した動画はありません
            </Text>
          ) : (
            recents.map((video) => {
              const isFav = favorites.some((f) => f.videoId === video.videoId);
              return (
                <Pressable
                  key={video.videoId}
                  onPress={() => handlePlayRecent(video)}
                  className="bg-surface-container-lowest active:opacity-90"
                  style={[styles.songCard, metrics.card, shadowStyle]}
                  accessibilityRole="button"
                  accessibilityLabel={`${video.title}を再生、${formatRelativeVideoDate(video.lastWatchedAt, today)}`}
                  accessibilityActions={favoriteActions(isFav)}
                  onAccessibilityAction={onFavoriteAction(() => handleToggleFavorite(video))}
                >
                  <Image
                    source={{ uri: youtubeThumbnail(video.videoId) }}
                    resizeMode="cover"
                    style={[styles.thumb, metrics.thumb]}
                  />
                  <View className="flex-1 min-w-0 pr-xl">
                    <Text
                      className="text-on-surface"
                      style={metrics.title}
                      numberOfLines={2}
                    >
                      {video.title}
                    </Text>
                    <Text
                      className="text-label-sm mt-1"
                      style={{ color: colors.onSurfaceVariant, fontWeight: "600" }}
                    >
                      {formatRelativeVideoDate(video.lastWatchedAt, today)}
                    </Text>
                  </View>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      handleToggleFavorite(video);
                    }}
                    className="active:opacity-70"
                    style={styles.starPosition}
                    accessibilityRole="button"
                    accessibilityLabel={isFav ? "お気に入りから削除" : "お気に入りに追加"}
                  >
                    <Icon
                      name={isFav ? "star" : "star_outline"}
                      size={22}
                      color={isFav ? colors.primary : colors.outline}
                    />
                  </Pressable>
                </Pressable>
              );
            })
          )}
        </View>

        {/* お気に入り */}
        <Text accessibilityRole="header" className="text-label-sm text-on-surface-variant mt-xl mb-sm">
          お気に入り
        </Text>
        <View style={{ gap: 16 }}>
          {readStatus(favoritesQuery) === "error" ? (
            <ReadErrorCard title="お気に入りを読み込めませんでした" onRetry={() => refetchAll(favoritesQuery)} />
          ) : readStatus(favoritesQuery) === "pending" ? (
            <SectionLoading testID="favorites-loading" />
          ) : favorites.length === 0 ? (
            <Text className="text-on-surface-variant text-body-md text-center py-lg">
              最近見た動画の☆を押すとここに追加されます
            </Text>
          ) : (
            favorites.map((video) => (
              <Pressable
                key={video.videoId}
                onPress={() => handlePlayFavorite(video)}
                className="bg-surface-container-lowest active:opacity-90"
                style={[styles.songCard, metrics.card, shadowStyle]}
                accessibilityRole="button"
                accessibilityLabel={`${video.title}を再生、${formatRelativeVideoDate(video.addedAt, today)}`}
                accessibilityActions={favoriteActions(true)}
                onAccessibilityAction={onFavoriteAction(() => removeFavorite(video.videoId))}
              >
                <Image
                  source={{ uri: youtubeThumbnail(video.videoId) }}
                  resizeMode="cover"
                  style={[styles.thumb, metrics.thumb]}
                />
                <View className="flex-1 min-w-0 pr-xl">
                  <Text
                    className="text-on-surface"
                    style={metrics.title}
                    numberOfLines={2}
                  >
                    {video.title}
                  </Text>
                  <Text
                    className="text-label-sm mt-1"
                    style={{ color: colors.onSurfaceVariant, fontWeight: "600" }}
                  >
                    {formatRelativeVideoDate(video.addedAt, today)}
                  </Text>
                </View>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    removeFavorite(video.videoId);
                  }}
                  className="active:opacity-70"
                  style={styles.starPosition}
                  accessibilityRole="button"
                  accessibilityLabel="お気に入りから削除"
                >
                  <Icon name="star" size={22} color={colors.primary} />
                </Pressable>
              </Pressable>
            ))
          )}
        </View>
      </ScrollView>
      {removed ? (
        <UndoToast
          message={`「${removed.video.title}」をお気に入りから外しました`}
          onUndo={undoRemove}
          style={styles.toast}
        />
      ) : null}
    </View>
  );
}

/** 一覧を読み込んでいる間、空状態の文言と同じ余白で出す読み込み表示 */
function SectionLoading({ testID }: { testID: string }) {
  return (
    <View testID={testID} className="py-lg items-center" accessible accessibilityLabel="読み込み中">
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
