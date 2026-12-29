import type { ReminderTime } from "@/shared/lib/schemas/reminderSettings";
import {
  PRACTICE_DAY_START_HOUR,
  diffPracticeDays,
  isSamePracticeDay,
  practiceDateOf,
  toPracticeDay,
  type PracticeDay,
} from "@/shared/lib/practiceDay";

/** 傾向の算出に使う直近の日数 */
const LOOKBACK_DAYS = 28;
/** 傾向として採用する最小の練習日数 */
const MIN_SAMPLES = 2;
/** 記録が足りないときの送信時刻（分） */
const DEFAULT_MINUTES = 20 * 60;
/** 記録時刻は練習の終わりなので、その分だけ前に送る（分） */
const LEAD_MINUTES = 30;
const ROUND_MINUTES = 15;
const EARLIEST_MINUTES = 7 * 60;
const LATEST_MINUTES = 22 * 60;
const MINUTES_PER_DAY = 24 * 60;

// hourがマイナスや24以上になりうる中間値でも hour*60+minute が元のminutesへ正しく戻るよう、
// JSの%ではなくfloorベースの剰余で分を求める（clampReminderTimeでの再計算を壊さないため）
function toReminderTime(minutes: number): ReminderTime {
  const hour = Math.floor(minutes / 60);
  return {
    hour,
    minute: (minutes - hour * 60) as ReminderTime["minute"],
  };
}

/** 中央値を返す。偶数個のときは、平均で一度も弾いていない時刻にしないよう小さい方の値を使う */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/** 記録日時を「練習日の曜日」と「練習日0時からの分」（深夜の記録は24時以降）に直す */
function toPracticeClock(date: Date): { day: PracticeDay; weekday: number; minutes: number } {
  const minutes = date.getHours() * 60 + date.getMinutes();
  return {
    day: toPracticeDay(date),
    weekday: practiceDateOf(date).getDay(),
    minutes: date.getHours() < PRACTICE_DAY_START_HOUR ? minutes + MINUTES_PER_DAY : minutes,
  };
}

/** 練習日ごとに、その日の最初の記録だけを残す（1日に何本記録しても傾向の重みを変えないため） */
function firstClockPerDay(clocks: ReturnType<typeof toPracticeClock>[]) {
  const firstByDay = new Map<PracticeDay, ReturnType<typeof toPracticeClock>>();
  for (const clock of clocks) {
    const first = firstByDay.get(clock.day);
    if (!first || clock.minutes < first.minutes) firstByDay.set(clock.day, clock);
  }
  return [...firstByDay.values()];
}

/**
 * 練習記録の時刻の傾向から、指定日のリマインド送信時刻を決める
 *
 * 直近28日の練習日ごとの最初の記録のうち、指定日と同じ曜日が2日以上あればその曜日だけ、無ければ全曜日の
 * ローカル時刻の中央値を取り、30分前・15分単位切り捨て・07:00〜22:00に収める。
 * 0〜4時の記録は前日の24〜28時として扱い、曜日も前日に入れる。
 * 練習日が2日未満なら20:00を返す
 * @param params.practiceDates - 練習記録の日時（ISO 8601）
 * @param params.targetDay - 送信する日（時刻は無視する）
 * @param params.now - 現在日時
 */
export function resolveReminderTime({
  practiceDates,
  targetDay,
  now,
}: {
  practiceDates: string[];
  targetDay: Date;
  now: Date;
}): ReminderTime {
  const recent = firstClockPerDay(
    practiceDates
      .map((date) => new Date(date))
      .filter((date) => {
        if (Number.isNaN(date.getTime()) || date.getTime() > now.getTime()) return false;
        // 時刻で切ると、端の日だけ朝の記録が落ちて夜の記録が「その日の最初」になる
        return diffPracticeDays(date, now) <= LOOKBACK_DAYS;
      })
      .map(toPracticeClock),
  );
  const sameWeekday = recent.filter((clock) => clock.weekday === targetDay.getDay());
  const samples =
    sameWeekday.length >= MIN_SAMPLES
      ? sameWeekday
      : recent.length >= MIN_SAMPLES
        ? recent
        : [];
  if (samples.length === 0) {
    return toReminderTime(DEFAULT_MINUTES);
  }

  const lead = median(samples.map((clock) => clock.minutes)) - LEAD_MINUTES;
  const rounded = Math.floor(lead / ROUND_MINUTES) * ROUND_MINUTES;
  return clampReminderTime(toReminderTime(rounded));
}

/**
 * 次にリマインドを送る日時を返す
 *
 * 今日の練習日にまだ練習記録も活動も無く、今日の送信時刻が未来なら今日。それ以外は次の練習日。
 * 送信時刻は手動指定があればそれを、無ければ送る日ごとの傾向を使う
 * @param params.practiceDates - 練習記録の日時（ISO 8601）。傾向と当日判定の両方に使う
 * @param params.activityDates - 当日判定にだけ使う日時（フレーズ保存など）
 * @param params.override - 手動で指定した送信時刻（無ければnull）
 * @param params.now - 現在日時
 */
export function computeNextFireAt({
  practiceDates,
  activityDates = [],
  override,
  now,
}: {
  practiceDates: string[];
  /** 送信時刻の傾向には使わず、当日に活動があったかの判定だけに使う日時（フレーズ保存など） */
  activityDates?: string[];
  override: ReminderTime | null;
  now: Date;
}): Date {
  const fireAtOn = (offsetDays: number): Date =>
    resolveFireAt({ practiceDates, override, now, day: addDays(practiceDateOf(now), offsetDays) });

  const practicedToday = [...practiceDates, ...activityDates].some((date) =>
    isSamePracticeDay(new Date(date), now),
  );
  if (!practicedToday) {
    const today = fireAtOn(0);
    if (today.getTime() > now.getTime()) {
      return today;
    }
  }
  return fireAtOn(1);
}

/** 次のリマインドの後もアプリを開かなかったときに送る、フォローアップの日（次のリマインドからの日数） */
const FOLLOW_UP_OFFSET_DAYS = [1, 3];

/**
 * 次のリマインドの後もアプリを開かなかったときに送る、フォローアップの日時を古い順に返す
 * 最後の練習の翌日に次のリマインドが届くため、最後の練習から2日後と4日後になる
 * @param params.nextFireAt - 次のリマインドの日時
 */
export function computeFollowUpFireAts({
  practiceDates,
  override,
  now,
  nextFireAt,
}: {
  practiceDates: string[];
  override: ReminderTime | null;
  now: Date;
  nextFireAt: Date;
}): Date[] {
  return FOLLOW_UP_OFFSET_DAYS.map((days) =>
    resolveFireAt({ practiceDates, override, now, day: addDays(nextFireAt, days) }),
  );
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** 指定した日の送信日時を、手動指定があればその時刻、無ければその日の傾向で決める */
function resolveFireAt({
  practiceDates,
  override,
  now,
  day,
}: {
  practiceDates: string[];
  override: ReminderTime | null;
  now: Date;
  day: Date;
}): Date {
  const time = override ?? resolveReminderTime({ practiceDates, targetDay: day, now });
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.hour, time.minute);
}

/**
 * 送信時刻を07:00〜22:00の範囲に収める
 * @param time - 収める時刻
 */
export function clampReminderTime(time: ReminderTime): ReminderTime {
  const minutes = time.hour * 60 + time.minute;
  return toReminderTime(Math.min(Math.max(minutes, EARLIEST_MINUTES), LATEST_MINUTES));
}

/**
 * 送信時刻を指定の分だけずらし、07:00〜22:00の範囲に収める
 * 上限・下限に達したら日をまたいで巻き戻さず、その時刻で止まる
 * @param time - 元の時刻
 * @param deltaMinutes - ずらす分（15の倍数）
 */
export function shiftReminderTime(time: ReminderTime, deltaMinutes: number): ReminderTime {
  const total = time.hour * 60 + time.minute + deltaMinutes;
  return clampReminderTime(toReminderTime(total));
}

/**
 * 送信時刻を「21:30」形式の文字列にする
 * @param time - 表示する時刻
 */
export function formatReminderTime(time: ReminderTime): string {
  return `${time.hour}:${String(time.minute).padStart(2, "0")}`;
}

/**
 * 送信時刻を読み上げ用の「21時30分」形式（ちょうどの時刻は「21時」）の文字列にする
 * @param time - 読み上げる時刻
 */
export function formatReminderTimeForSpeech(time: ReminderTime): string {
  return time.minute === 0 ? `${time.hour}時` : `${time.hour}時${time.minute}分`;
}

/** 通知の予約日時を「12/30 20:00」の形にする */
export function formatFireAt(date: Date): string {
  const time = `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
  return `${date.getMonth() + 1}/${date.getDate()} ${time}`;
}
