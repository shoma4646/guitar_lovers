import { useMutation, useQueryClient } from "@tanstack/react-query";
import { syncReminder } from "@/features/reminder/services/reminderScheduler";
import { createCachedReminderInputsLoader } from "./cachedReminderInputs";
import { reminderQueryKeys } from "./useReminderSettings";

/**
 * 失敗したリマインドの予約を作り直し、終わったらリマインド関連の表示を取り直す
 * 作り直しの成否はsyncReminderの仕様どおり例外ではなく、取り直した次回予定のsyncFailedに出る
 */
export function useRetryReminderSync() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => syncReminder(createCachedReminderInputsLoader(queryClient)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: reminderQueryKeys.all }),
  });
}
