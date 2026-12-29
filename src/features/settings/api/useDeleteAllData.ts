import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteAllData } from "@/shared/services/storage";
import { usePracticeStore } from "@/stores/practice";

/** 端末に保存した全てのデータを消し、画面とキャッシュも起動直後の状態に戻す */
export function useDeleteAllData() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteAllData,
    onSuccess: () => {
      usePracticeStore.getState().resetAll();
      void queryClient.resetQueries();
    },
  });
}
