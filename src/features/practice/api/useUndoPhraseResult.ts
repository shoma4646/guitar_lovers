import { useMutation, useQueryClient } from "@tanstack/react-query";
import { undoPhraseResult } from "@/shared/services/storage";
import type { PhraseAttempt } from "@/shared/types/models";
import { showMutationError } from "@/shared/lib/showMutationError";
import { phraseAttemptsQueryKey } from "./usePhraseAttempts";

/** 記録したフレーズ練習の結果を1件取り消す */
export function useUndoPhraseResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (attempt: Pick<PhraseAttempt, "id">) => undoPhraseResult(attempt),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: phraseAttemptsQueryKey });
    },
    onError: showMutationError,
  });
}
