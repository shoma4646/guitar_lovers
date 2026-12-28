import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updatePracticePhrase } from "@/shared/services/storage";
import type { PracticePhrase } from "@/shared/types/models";
import { showMutationError } from "@/shared/lib/showMutationError";
import { practicePhrasesQueryKey } from "./usePracticePhrases";

type PhrasePatch = Partial<Omit<PracticePhrase, "id">>;

type UpdateArgs = {
  id: string;
  patch: PhrasePatch;
};

/** 練習フレーズの一部フィールドを更新する */
export function useUpdatePracticePhrase() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: UpdateArgs) => updatePracticePhrase(id, patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: practicePhrasesQueryKey });
    },
    onError: showMutationError,
  });
}
