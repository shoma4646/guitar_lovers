import type {
  PhraseAttempt,
  PracticePhrase,
  PracticeSession,
} from "@/shared/types/models";
import type { ReminderSettings } from "@/shared/lib/schemas/reminderSettings";
import { computeFollowUpFireAts, computeNextFireAt } from "./reminderTime";
import { buildFollowUpMessage, buildReminderMessage, pickReminderPhrase } from "./reminderMessage";

/** リマインド通知のdataに入れる種別。通知タップ時の判定に使う */
export const REMINDER_DATA_TYPE = "practice-reminder";

/** リマインド通知のdataに入れる内容 */
export type ReminderNotificationData = { type: typeof REMINDER_DATA_TYPE; phraseId: string };

/** 予約するリマインド通知の内容 */
export type ReminderPlan = {
  fireAt: Date;
  title: string;
  body: string;
  data: ReminderNotificationData;
};

/** 通知のdataがリマインド通知のものかを判定する型ガード */
export function isReminderNotificationData(
  data: Record<string, unknown> | undefined,
): data is ReminderNotificationData {
  return !!data && data.type === REMINDER_DATA_TYPE && typeof data.phraseId === "string";
}

/**
 * 設定と練習データから、予約するリマインド通知を届く順に決める
 * 先頭が次のリマインドで、残りはその後もアプリを開かなかったときのフォローアップ。
 * 設定がOFF、または対象フレーズが無ければ空を返す
 * @param params.now - 現在日時
 */
export function planReminders({
  phrases,
  attempts,
  sessions,
  settings,
  now,
}: {
  phrases: PracticePhrase[];
  attempts: PhraseAttempt[];
  sessions: PracticeSession[];
  settings: ReminderSettings;
  now: Date;
}): ReminderPlan[] {
  if (!settings.enabled) return [];
  const phrase = pickReminderPhrase(phrases, attempts);
  if (!phrase) return [];

  const practiceDates = [
    ...attempts.map((a) => a.date),
    ...sessions.filter((s) => !s.timeUnknown).map((s) => s.date),
  ];
  const override = settings.timeOverride;
  const nextFireAt = computeNextFireAt({
    practiceDates,
    activityDates: [
      ...phrases.map((p) => p.createdAt),
      ...sessions.filter((s) => s.timeUnknown).map((s) => s.date),
    ],
    override,
    now,
  });
  const phraseAttempts = attempts.filter((a) => a.phraseId === phrase.id);
  const data: ReminderNotificationData = { type: REMINDER_DATA_TYPE, phraseId: phrase.id };
  return [
    { fireAt: nextFireAt, ...buildReminderMessage({ phrase, phraseAttempts, fireAt: nextFireAt }), data },
    ...computeFollowUpFireAts({ practiceDates, override, now, nextFireAt }).map((fireAt, index) => ({
      fireAt,
      ...buildFollowUpMessage({ phrase, phraseAttempts, fireAt, index }),
      data,
    })),
  ];
}
