import { useMutation, useQueryClient } from "@tanstack/react-query";
import { clearRecentVideos, removeRecentVideo, restoreRecentVideo } from "@/shared/services/storage";
import type { RecentVideo } from "@/shared/types/models";
import { showMutationError } from "@/shared/lib/showMutationError";
import { SKIP_REMINDER_SYNC_META } from "@/features/reminder/services/reminderSyncSubscription";
import { recentVideosQueryKey } from "./useRecentVideos";

type EditArgs =
  | { type: "remove"; videoId: string }
  | { type: "restore"; video: RecentVideo }
  | { type: "clear" };

function editRecentVideos(args: EditArgs): Promise<void> {
  switch (args.type) {
    case "remove":
      return removeRecentVideo(args.videoId);
    case "restore":
      return restoreRecentVideo(args.video);
    case "clear":
      return clearRecentVideos();
  }
}

/** 最近視聴した動画を1件消す・消した1件を戻す・全て消す */
export function useEditRecentVideos() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: SKIP_REMINDER_SYNC_META,
    mutationFn: editRecentVideos,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: recentVideosQueryKey });
    },
    onError: showMutationError,
  });
}
