import { useCallback } from "react";
import { Alert } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { getReminderSettings, updateReminderSettings } from "@/shared/services/storage";
import {
  ensureReminderPermission,
  getReminderPermission,
  syncReminder,
} from "@/features/reminder/services/reminderScheduler";
import { createCachedReminderInputsLoader } from "@/features/reminder/api/cachedReminderInputs";
import { reminderQueryKeys } from "@/features/reminder/api/useReminderSettings";

/**
 * フレーズ保存後に通知許可を依頼する関数を返す
 *
 * アプリ内で一度でも依頼していれば何もしない（依頼済みかはアプリの記録だけで判定する）。
 * ただし、リマインドがONなのにOSへ依頼した形跡が無いときは、バックアップから別の端末へ移したとみなしてもう一度依頼する。
 * OSの許可ダイアログは一度しか出せないため、先にアプリ内で確認し、受け取ると答えた場合だけOSに依頼する。
 * OSで許可済みならOSのダイアログは出さずにリマインドをONにし、拒否済みで再依頼できなければ確認も出さない
 */
export function useReminderPermissionPrompt(): () => Promise<void> {
  const queryClient = useQueryClient();

  return useCallback(async () => {
    try {
      const settings = await getReminderSettings();
      if (settings.permissionPromptedAt && !settings.enabled) return;
      const permission = await getReminderPermission();
      if (settings.enabled && !permission.undetermined) return;
      if (!permission.granted && !permission.undetermined) return;

      // 依頼済みフラグはAlertの各ボタンが押された後に書く。表示前に書くと、
      // 表示中のクラッシュ・強制終了で二度と依頼できなくなる
      const markPrompted = () =>
        updateReminderSettings({ permissionPromptedAt: new Date().toISOString() }).catch((e) =>
          console.error("[reminder] 通知許可の依頼記録に失敗", e),
        );

      Alert.alert("練習リマインド", "明日、このフレーズの続きを通知でお知らせしますか？", [
        {
          text: "今はしない",
          style: "cancel",
          onPress: () => {
            void markPrompted()
              // ONのまま残すと、フレーズを保存するたびに同じ確認が出る
              .then(() => (settings.enabled ? updateReminderSettings({ enabled: false }) : undefined))
              .catch((e) => console.error("[reminder] リマインドをOFFにできませんでした", e))
              .then(() => queryClient.invalidateQueries({ queryKey: reminderQueryKeys.all }));
          },
        },
        {
          text: "通知を受け取る",
          onPress: () => {
            void (async () => {
              await markPrompted();
              const granted = await ensureReminderPermission();
              if (granted) {
                await updateReminderSettings({ enabled: true });
              }
              await syncReminder(createCachedReminderInputsLoader(queryClient));
              queryClient.invalidateQueries({ queryKey: reminderQueryKeys.all });
            })().catch((e) => console.error("[reminder] 通知許可の依頼に失敗", e));
          },
        },
      ]);
    } catch (e) {
      console.error("[reminder] 通知許可の確認に失敗", e);
    }
  }, [queryClient]);
}
