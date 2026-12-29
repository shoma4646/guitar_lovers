import { Alert } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createCachedReminderInputsLoader } from "@/features/reminder/api/cachedReminderInputs";
import { getLastSyncError, syncReminder } from "@/features/reminder/services/reminderScheduler";
import { deleteAllData } from "@/shared/services/storage";
import { usePracticeStore } from "@/stores/practice";

/**
 * 端末に保存した全てのデータを消し、画面・キャッシュ・リマインドの予約も起動直後の状態に戻す
 * 設定画面を閉じた後に終わっても伝わるよう、結果はここで知らせる
 */
export function useDeleteAllData() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteAllData,
    onSuccess: async () => {
      usePracticeStore.getState().resetAll();
      void queryClient.resetQueries();
      await syncReminder(createCachedReminderInputsLoader(queryClient));
      Alert.alert(
        "すべてのデータを削除しました",
        getLastSyncError() === null
          ? undefined
          : "リマインドの通知の予約だけ取り消せませんでした。アプリを開き直すと、もう一度取り消します",
      );
    },
    onError: (error) => {
      console.error("[settings] 全データの削除に失敗", error);
      // 一部だけ消えて失敗することがあるため、残ったデータを読み直して画面に合わせる
      void queryClient.resetQueries();
      Alert.alert("削除できませんでした", "時間をおいて、もう一度お試しください");
    },
  });
}
