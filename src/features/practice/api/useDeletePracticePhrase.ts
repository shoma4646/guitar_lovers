import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deletePracticePhrase } from "@/shared/services/storage";
import { showMutationError } from "@/shared/lib/showMutationError";
import { practicePhrasesQueryKey } from "./usePracticePhrases";

/** 練習フレーズをAsyncStorageから削除する。練習した日の記録を減らさないよう、フレーズの練習結果は残る */
export function useDeletePracticePhrase() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deletePracticePhrase(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: practicePhrasesQueryKey }),
    onError: showMutationError,
  });
}
