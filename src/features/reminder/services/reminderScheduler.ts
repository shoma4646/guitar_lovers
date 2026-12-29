/**
 * リマインド通知の予約と通知許可を扱うサービス
 * 予約は固定identifierの3件（次の1件とフォローアップ2件）までにし、呼ぶたびに最新のデータで作り直す
 */

import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import type { PhraseAttempt, PracticePhrase, PracticeSession } from "@/shared/types/models";
import type { ReminderSettings } from "@/shared/lib/schemas/reminderSettings";
import { planReminders, type ReminderPlan } from "../lib/planReminder";

/** 次のリマインド通知のidentifier */
export const REMINDER_NOTIFICATION_ID = "practice-reminder";
/** 予約するリマインド通知のidentifierを、届く順に並べたもの */
export const REMINDER_NOTIFICATION_IDS = [
  REMINDER_NOTIFICATION_ID,
  "practice-reminder-followup-1",
  "practice-reminder-followup-2",
] as const;
const REMINDER_CHANNEL_ID = "practice-reminder";
/**
 * 予約した発火日時（epoch ms）を入れる content.data のキー
 * OSが返す trigger は Android が value、iOS が予約時点からの相対秒になり絶対日時に戻せないため、予約時の値を自分で持つ
 */
const FIRE_AT_DATA_KEY = "fireAt";

/** リマインド通知の許可状態 */
export type ReminderPermission = {
  granted: boolean;
  /** OSの許可ダイアログをまだ出せるか */
  canAskAgain: boolean;
  /** まだ一度も許可・拒否していないか */
  undetermined: boolean;
};

function isGranted(status: Notifications.NotificationPermissionsStatus): boolean {
  return (
    status.granted ||
    status.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL
  );
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
    name: "練習リマインド",
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

/**
 * 現在の通知許可状態を返す
 */
export async function getReminderPermission(): Promise<ReminderPermission> {
  const status = await Notifications.getPermissionsAsync();
  const granted = isGranted(status);
  return {
    granted,
    canAskAgain: status.canAskAgain,
    undetermined:
      !granted &&
      status.canAskAgain &&
      (status.ios === undefined ||
        status.ios.status === Notifications.IosAuthorizationStatus.NOT_DETERMINED),
  };
}

/**
 * 通知許可を確認し、未許可でまだ依頼できるならOSの許可ダイアログを出す
 * @returns 許可されていればtrue
 */
export async function ensureReminderPermission(): Promise<boolean> {
  // Android 13以降はチャンネルが1つも無いと許可ダイアログが出ない
  await ensureAndroidChannel();
  const current = await Notifications.getPermissionsAsync();
  if (isGranted(current)) return true;
  if (!current.canAskAgain) return false;
  const requested = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true },
  });
  return isGranted(requested);
}

/** 予約を決めるのに使う保存済みの設定と練習データ */
export type ReminderInputs = {
  phrases: PracticePhrase[];
  attempts: PhraseAttempt[];
  sessions: PracticeSession[];
  settings: ReminderSettings;
};

/** 予約を決めるのに使うデータを読み込む関数 */
export type ReminderInputsLoader = () => Promise<ReminderInputs>;

/**
 * 保存済みの設定と練習データから、予約するリマインド通知を届く順に求める
 * @param loadInputs - データの読み込み方
 */
export async function loadReminderPlans(
  loadInputs: ReminderInputsLoader,
): Promise<ReminderPlan[]> {
  return planReminders({ ...(await loadInputs()), now: new Date() });
}

async function syncOnce(loadInputs: ReminderInputsLoader): Promise<void> {
  const permission = await Notifications.getPermissionsAsync();
  const plans = isGranted(permission) ? await loadReminderPlans(loadInputs) : [];

  const cancelled = await Promise.allSettled(
    REMINDER_NOTIFICATION_IDS.map((id) => Notifications.cancelScheduledNotificationAsync(id)),
  );
  if (plans.length > 0) {
    await ensureAndroidChannel();
    for (const [index, identifier] of REMINDER_NOTIFICATION_IDS.entries()) {
      const plan = plans[index];
      if (plan) await scheduleReminder(identifier, plan);
    }
  }
  // 同じidentifierの予約は上書きされるため、取り消しに失敗しても予約まで進めてから失敗を伝える
  const failure = cancelled.find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
}

async function scheduleReminder(identifier: string, plan: ReminderPlan): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    identifier,
    content: {
      title: plan.title,
      body: plan.body,
      data: { ...plan.data, [FIRE_AT_DATA_KEY]: plan.fireAt.getTime() },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: plan.fireAt,
      channelId: REMINDER_CHANNEL_ID,
    },
  });
}

let running: Promise<void> | null = null;
/** 次の作り直しで使う読み込み方（作り直しの依頼が無ければnull） */
let pendingLoader: ReminderInputsLoader | null = null;
let lastSyncError: unknown = null;

/** 直前のsyncReminderの結果。失敗していればその例外、成功していればnull */
export function getLastSyncError(): unknown {
  return lastSyncError;
}

/**
 * リマインド通知の予約を最新の状態に合わせる（何度呼んでも予約は次の1件とフォローアップ2件まで）
 *
 * 許可が無い・設定がOFF・対象フレーズが無ければ予約を取り消す。
 * 実行中に呼ばれたら実行中の処理を共有し、終わった後にもう1回だけ作り直す。
 * 失敗はログに残すだけで例外にしないが、getLastSyncErrorで読み出せる
 * @param loadInputs - データの読み込み方。作り直しが重なったら最後に渡されたものを使う
 */
export function syncReminder(loadInputs: ReminderInputsLoader): Promise<void> {
  pendingLoader = loadInputs;
  if (running) return running;
  running = (async () => {
    try {
      while (pendingLoader) {
        const load = pendingLoader;
        pendingLoader = null;
        try {
          await syncOnce(load);
          lastSyncError = null;
        } catch (e) {
          lastSyncError = e;
          console.error("[reminder] 通知の予約の更新に失敗", e);
        }
      }
    } finally {
      running = null;
    }
  })();
  return running;
}

function extractFireAt(data: Record<string, unknown> | undefined): Date | null {
  const value = data?.[FIRE_AT_DATA_KEY];
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * 実際に予約されている次のリマインド通知の発火日時を返す（予約が無ければnull）
 * 計算結果ではなくOSに登録済みの予約そのものを見る
 */
export async function getScheduledReminderFireAt(): Promise<Date | null> {
  const requests = await Notifications.getAllScheduledNotificationsAsync();
  const request = requests.find((r) => r.identifier === REMINDER_NOTIFICATION_ID);
  return request ? extractFireAt(request.content.data) : null;
}
