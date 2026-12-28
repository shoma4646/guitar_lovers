import { useCallback } from "react";
import { usePracticeStore } from "@/stores/practice";
import { useConfirmPhraseSwitch } from "./useConfirmPhraseSwitch";

/** 読み込み中の動画を閉じ、メトロノームも止める操作を返す。未記録の練習や未保存の内容があれば確認してから閉じる */
export function useCloseVideo(): () => void {
  const confirmSwitch = useConfirmPhraseSwitch();
  const clearVideo = usePracticeStore((s) => s.clearVideo);
  const setToolsSheetOpen = usePracticeStore((s) => s.setToolsSheetOpen);
  const setMetronomeEnabled = usePracticeStore((s) => s.setMetronomeEnabled);

  return useCallback(() => {
    confirmSwitch(
      () => {
        setToolsSheetOpen(false);
        setMetronomeEnabled(false);
        clearVideo();
      },
      undefined,
      { action: "close" },
    );
  }, [confirmSwitch, setToolsSheetOpen, setMetronomeEnabled, clearVideo]);
}
