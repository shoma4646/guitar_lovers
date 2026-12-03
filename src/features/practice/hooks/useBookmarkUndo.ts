import { useCallback, useEffect, useState } from "react";
import { usePracticeStore } from "@/stores/practice";
import { useUndoExpiry } from "@/shared/hooks/useUndoExpiry";
import type { Bookmark } from "@/shared/types/models";

type RemovedBookmark = { bookmark: Bookmark; videoId: string | null };

/**
 * ブックマークの削除と「元に戻す」。
 * 取り消し待ちは時間切れ・次の削除・道具シートを閉じる・動画の切り替えで終わる
 */
export function useBookmarkUndo() {
  const loadedVideoId = usePracticeStore((s) => s.loadedVideoId);
  const sheetOpen = usePracticeStore((s) => s.toolsSheetOpen);
  const removeBookmarkInStore = usePracticeStore((s) => s.removeBookmark);
  const restoreBookmark = usePracticeStore((s) => s.restoreBookmark);
  const [removed, setRemoved] = useState<RemovedBookmark | null>(null);

  const clearRemoved = useCallback(() => setRemoved(null), []);
  useUndoExpiry(removed, clearRemoved);

  useEffect(() => {
    if (!sheetOpen) setRemoved(null);
  }, [sheetOpen]);

  useEffect(() => {
    setRemoved(null);
  }, [loadedVideoId]);

  const removeBookmark = useCallback(
    (id: string) => {
      const bookmark = usePracticeStore.getState().bookmarks.find((b) => b.id === id);
      if (!bookmark) return;
      removeBookmarkInStore(id);
      setRemoved({ bookmark, videoId: loadedVideoId });
    },
    [removeBookmarkInStore, loadedVideoId],
  );

  const undoRemoveBookmark = useCallback(() => {
    if (!removed) return;
    if (removed.videoId === usePracticeStore.getState().loadedVideoId) restoreBookmark(removed.bookmark);
    setRemoved(null);
  }, [removed, restoreBookmark]);

  return { removedBookmark: removed?.bookmark ?? null, removeBookmark, undoRemoveBookmark };
}
