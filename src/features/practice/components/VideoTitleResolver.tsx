import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { favoriteVideosQueryKey } from "@/features/practice/api/useFavoriteVideos";
import { practicePhrasesQueryKey } from "@/features/practice/api/usePracticePhrases";
import { recentVideosQueryKey } from "@/features/practice/api/useRecentVideos";
import { fetchVideoTitle } from "@/features/practice/services/fetchVideoTitle";
import { isYouTubeVideoId } from "@/shared/lib/schemas/youtubeVideoId";
import { isProvisionalVideoTitle } from "@/shared/lib/videoTitle";
import { findKnownVideoTitle, replaceProvisionalVideoTitles } from "@/shared/services/storage";
import { usePracticeStore } from "@/stores/practice";

/**
 * 仮の名前のまま開いた動画の名前を、保存済みのデータ、無ければYouTubeから裏で調べ、画面と保存済みのデータの仮の名前を置き換える（何も描画しない）
 *
 * 再生は待たせない。取得できなければ仮の名前のまま使い、次に開いたときにもう一度調べる
 */
export function VideoTitleResolver() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const resolve = async (videoId: string) => {
      const title: string =
        (await findKnownVideoTitle(videoId)) ??
        (await queryClient.fetchQuery<string>({
          queryKey: ["practice", "videoTitle", videoId],
          queryFn: () => fetchVideoTitle(videoId),
          staleTime: Infinity,
          retry: false,
          networkMode: "always",
        }));
      usePracticeStore.getState().resolveVideoTitle(videoId, title);
      await replaceProvisionalVideoTitles(videoId, title);
      await Promise.all(
        [recentVideosQueryKey, favoriteVideosQueryKey, practicePhrasesQueryKey].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      );
    };

    return usePracticeStore.subscribe((state, prev) => {
      const { loadedVideoId: videoId, videoTitle } = state;
      const reopened =
        state.videoLoadNonce !== prev.videoLoadNonce || state.videoRetargetNonce !== prev.videoRetargetNonce;
      if (!reopened && videoId === prev.loadedVideoId && videoTitle === prev.videoTitle) return;
      if (videoId === null || !isYouTubeVideoId(videoId)) return;
      if (!isProvisionalVideoTitle(videoTitle, videoId)) return;
      resolve(videoId).catch((error) => console.warn("[videoTitle] 動画の名前を置き換えられませんでした", error));
    });
  }, [queryClient]);

  return null;
}
