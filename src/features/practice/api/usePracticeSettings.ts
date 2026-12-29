import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getPracticeSettings, updatePracticeSettings } from "@/shared/services/storage";
import { DEFAULT_PRACTICE_SETTINGS, type PracticeSettings } from "@/shared/lib/schemas/practiceSettings";
import { showMutationError } from "@/shared/lib/showMutationError";
import { SKIP_REMINDER_SYNC_META } from "@/features/reminder/services/reminderSyncSubscription";

const QUERY_KEY = ["practice", "settings"] as const;

/**
 * 練習設定と、その一部を変えて保存する関数を返す
 * 読み込み中・読めないときは既定値を返す。変更はすぐ反映し、保存できなければ知らせて保存済みの値へ戻す
 */
export function usePracticeSettings(): {
  settings: PracticeSettings;
  updateSettings: (patch: Partial<PracticeSettings>) => void;
} {
  const queryClient = useQueryClient();
  const { data: settings = DEFAULT_PRACTICE_SETTINGS } = useQuery<PracticeSettings>({
    queryKey: QUERY_KEY,
    queryFn: getPracticeSettings,
    networkMode: "always",
  });
  const { mutate } = useMutation({
    meta: SKIP_REMINDER_SYNC_META,
    networkMode: "always",
    mutationKey: QUERY_KEY,
    mutationFn: updatePracticeSettings,
    onSuccess: (saved) => {
      // 続けて変えた分がまだ保存中なら、画面の選択を古い値へ戻さない
      if (queryClient.isMutating({ mutationKey: QUERY_KEY }) === 1) queryClient.setQueryData(QUERY_KEY, saved);
    },
    onError: (error) => {
      showMutationError(error);
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });
  const updateSettings = useCallback(
    (patch: Partial<PracticeSettings>) => {
      void queryClient.cancelQueries({ queryKey: QUERY_KEY });
      queryClient.setQueryData<PracticeSettings>(QUERY_KEY, (current) => ({
        ...(current ?? DEFAULT_PRACTICE_SETTINGS),
        ...patch,
      }));
      mutate(patch);
    },
    [queryClient, mutate],
  );
  return { settings, updateSettings };
}
