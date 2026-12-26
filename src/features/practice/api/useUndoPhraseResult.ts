import { useMutation, useQueryClient } from "@tanstack/react-query";
import { undoPhraseResult } from "@/shared/services/storage";
import type { PhraseAttempt } from "@/shared/types/models";
import { showMutationError } from "@/shared/lib/showMutationError";
import { phraseAttemptsQueryKey } from "./usePhraseAttempts";
import { practicePhrasesQueryKey } from "./usePracticePhrases";

/** 記録したフレーズ練習の結果を1件取り消し、フレーズの到達BPMも残りの記録に合わせて戻す */
export function useUndoPhraseResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (attempt: Pick<PhraseAttempt, "id" | "phraseId">) => undoPhraseResult(attempt),
    // 途中で失敗してもフレーズだけは更新済みのことがあるため、成否によらず取り直す
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: phraseAttemptsQueryKey });
      queryClient.invalidateQueries({ queryKey: practicePhrasesQueryKey });
    },
    onError: showMutationError,
  });
}
