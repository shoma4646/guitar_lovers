import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { syncReminder } from "@/features/reminder/services/reminderScheduler";
import { subscribeReminderSync } from "@/features/reminder/services/reminderSyncSubscription";
import { isReminderNotificationData } from "@/features/reminder/lib/planReminder";
import { reminderQueryKeys } from "@/features/reminder/api/useReminderSettings";
import { createCachedReminderInputsLoader } from "@/features/reminder/api/cachedReminderInputs";
import { getPhraseAttempts, getPracticePhrases } from "@/shared/services/storage";
import { buildTodayMenu } from "@/features/practice/lib/progression";
import { confirmPhraseSwitch } from "@/features/practice/hooks/useConfirmPhraseSwitch";
import { usePracticeStore } from "@/stores/practice";

/**
 * 通知が名指ししたフレーズの練習を開始する
 * 既に同じフレーズを練習中なら回数と練習時間を保ち、別の練習の記録などが失われるなら確認してから始める。
 * 削除済み・アーカイブ済みなら何もしない
 */
export async function startPhrasePracticeFromReminder(phraseId: string): Promise<void> {
  try {
    const [phrases, attempts] = await Promise.all([getPracticePhrases(), getPhraseAttempts()]);
    const entry = buildTodayMenu(phrases, attempts, new Date()).find((e) => e.phrase.id === phraseId);
    if (!entry) return;
    const { activePhrasePractice, setPracticeSubTab, startPhrasePractice } = usePracticeStore.getState();
    if (activePhrasePractice?.phrase.id === phraseId) {
      setPracticeSubTab("practice");
      return;
    }
    confirmPhraseSwitch(phrases, () => startPhrasePractice(entry.phrase, entry.today.targetBeforeToday));
  } catch (e) {
    console.error("[reminder] 通知タップでの練習開始に失敗", e);
  }
}

/**
 * リマインド通知とアプリの状態をつなぐ（何も描画しない）
 *
 * 起動時・前面復帰時・バックグラウンド移行時と、予約の入力を変えるmutationの成功時に
 * 画面と共有するキャッシュを使って予約を作り直し、リマインド通知のタップで名指しされたフレーズの練習を開始して練習タブを開く
 */
export function ReminderBridge() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const lastResponse = Notifications.useLastNotificationResponse();
  const isPracticeDraftSettled = usePracticeStore((s) => s.isPracticeDraftSettled);
  const handledResponseKey = useRef<string | null>(null);

  useEffect(() => {
    const loadInputs = createCachedReminderInputsLoader(queryClient);
    const refresh = () => {
      void syncReminder(loadInputs).then(() =>
        queryClient.invalidateQueries({ queryKey: reminderQueryKeys.all }),
      );
    };
    refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" || state === "background") {
        refresh();
      }
    });
    const unsubscribeMutations = subscribeReminderSync(queryClient, refresh);
    return () => {
      subscription.remove();
      unsubscribeMutations();
    };
  }, [queryClient]);

  useEffect(() => {
    // 練習の続きが戻る前に始めると、前回数えた回数が確認なしに失われる
    if (!lastResponse || !isPracticeDraftSettled) return;
    if (lastResponse.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const { request, date } = lastResponse.notification;
    if (!isReminderNotificationData(request.content.data)) return;

    // useLastNotificationResponseは再描画のたびに同じ応答を返すため、1回だけ遷移する
    const responseKey = `${request.identifier}:${date}`;
    if (handledResponseKey.current === responseKey) return;
    handledResponseKey.current = responseKey;
    // ネイティブ側に残った応答を消さないと、次回の通常起動でも同じ応答で遷移してしまう
    Notifications.clearLastNotificationResponse();
    void startPhrasePracticeFromReminder(request.content.data.phraseId);
    router.navigate("/(tabs)/practice");
  }, [lastResponse, isPracticeDraftSettled, router]);

  return null;
}
