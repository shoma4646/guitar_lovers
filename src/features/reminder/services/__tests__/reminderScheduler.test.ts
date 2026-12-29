// jest.mockのfactoryから参照するため、対象モジュールより先にimportしておく必要がある
import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { savePracticePhrase, updateReminderSettings } from "@/shared/services/storage";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import type { PracticePhrase } from "@/shared/types/models";
import { createCachedReminderInputsLoader } from "../../api/cachedReminderInputs";
import { isReminderNotificationData } from "../../lib/planReminder";
import {
  ensureReminderPermission,
  getLastSyncError,
  getReminderPermission,
  getScheduledReminderFireAt,
  loadReminderPlans,
  REMINDER_NOTIFICATION_ID,
  REMINDER_NOTIFICATION_IDS,
  syncReminder,
} from "../reminderScheduler";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);
jest.mock("expo-notifications", () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  IosAuthorizationStatus: { NOT_DETERMINED: 0, DENIED: 1, AUTHORIZED: 2, PROVISIONAL: 3 },
  AndroidImportance: { DEFAULT: 5 },
  SchedulableTriggerInputTypes: { DATE: "date" },
}));

const getPermissionsAsync = Notifications.getPermissionsAsync as jest.Mock;
const cancel = Notifications.cancelScheduledNotificationAsync as jest.Mock;
const schedule = Notifications.scheduleNotificationAsync as jest.Mock;

/** 次のリマインドの予約だけを古い順に返す（フォローアップを除く） */
const nextRequests = () =>
  schedule.mock.calls.map(([request]) => request).filter((request) => request.identifier === "practice-reminder");
const getAllScheduled = Notifications.getAllScheduledNotificationsAsync as jest.Mock;
const requestPermissionsAsync = Notifications.requestPermissionsAsync as jest.Mock;
const setNotificationChannel = Notifications.setNotificationChannelAsync as jest.Mock;

function permission(granted: boolean) {
  return { granted, canAskAgain: true, status: granted ? "granted" : "denied" };
}

function makePhrase(id: string): PracticePhrase {
  return {
    id,
    videoId: "abc123def45",
    videoTitle: "テスト動画",
    name: "イントロのリフ",
    startSec: 10,
    endSec: 20,
    initialBpm: 90,
    targetBpm: 120,
    playbackRate: 1,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
  };
}

/** 呼ぶたびに空のキャッシュから始め、端末の最新の保存値を読む */
const loadFromStorage = () => createCachedReminderInputsLoader(createTestQueryClient())();

describe("データの読み込み方の指定", () => {
  it("省略すると型エラーになる", () => {
    const callsWithoutLoader = [
      // @ts-expect-error 読み込み方は必須
      () => syncReminder(),
      // @ts-expect-error 読み込み方は必須
      () => loadReminderPlans(),
    ];
    expect(callsWithoutLoader).toHaveLength(2);
  });
});

describe("syncReminder", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
    getPermissionsAsync.mockResolvedValue(permission(true));
    // DEFAULT_REMINDER_SETTINGS.enabledはfalseなので、各テストで明示的にONへする
    await updateReminderSettings({ enabled: true });
  });

  it("許可済みでフレーズがあれば、固定identifierで取り消してから予約する", async () => {
    await savePracticePhrase(makePhrase("p1"));

    await syncReminder(loadFromStorage);

    expect(cancel).toHaveBeenCalledWith(REMINDER_NOTIFICATION_ID);
    expect(nextRequests()).toHaveLength(1);
    const request = schedule.mock.calls[0][0];
    expect(request.identifier).toBe(REMINDER_NOTIFICATION_ID);
    expect(request.content.data).toEqual({
      type: "practice-reminder",
      phraseId: "p1",
      fireAt: request.trigger.date.getTime(),
    });
    expect(request.trigger.date).toBeInstanceOf(Date);
    expect(isReminderNotificationData(request.content.data)).toBe(true);
    expect(cancel.mock.invocationCallOrder[0]).toBeLessThan(
      schedule.mock.invocationCallOrder[0],
    );
  });

  it("対象のフレーズが無くなったら、フォローアップも含めて全て取り消す", async () => {
    await syncReminder(loadFromStorage);

    expect(cancel.mock.calls.map(([id]) => id)).toEqual([...REMINDER_NOTIFICATION_IDS]);
    expect(schedule).not.toHaveBeenCalled();
  });

  it("フォローアップも、タップで練習を始められるデータと届く日時を持つ", async () => {
    await savePracticePhrase(makePhrase("p1"));

    await syncReminder(loadFromStorage);

    const requests = schedule.mock.calls.map(([request]) => request);
    expect(requests).toHaveLength(3);
    for (const request of requests) {
      expect(isReminderNotificationData(request.content.data)).toBe(true);
      expect(request.content.data).toMatchObject({ phraseId: "p1", fireAt: request.trigger.date.getTime() });
    }
  });

  it("続けて呼んでも毎回同じidentifierで作り直す", async () => {
    await savePracticePhrase(makePhrase("p1"));

    await syncReminder(loadFromStorage);
    await syncReminder(loadFromStorage);

    expect(nextRequests()).toHaveLength(2);
    expect(schedule.mock.calls.map(([request]) => request.identifier)).toEqual([
      ...REMINDER_NOTIFICATION_IDS,
      ...REMINDER_NOTIFICATION_IDS,
    ]);
    expect(cancel.mock.calls.map(([id]) => id)).toEqual([...REMINDER_NOTIFICATION_IDS, ...REMINDER_NOTIFICATION_IDS]);
    expect(cancel.mock.invocationCallOrder[5]).toBeLessThan(schedule.mock.invocationCallOrder[3]);
  });

  it("許可が無ければ取り消すだけで予約しない", async () => {
    await savePracticePhrase(makePhrase("p1"));
    getPermissionsAsync.mockResolvedValue(permission(false));

    await syncReminder(loadFromStorage);

    expect(cancel.mock.calls.map(([id]) => id)).toEqual([...REMINDER_NOTIFICATION_IDS]);
    expect(schedule).not.toHaveBeenCalled();
  });

  it("設定がOFFなら取り消すだけで予約しない", async () => {
    await savePracticePhrase(makePhrase("p1"));
    await updateReminderSettings({ enabled: false });

    await syncReminder(loadFromStorage);

    expect(cancel.mock.calls.map(([id]) => id)).toEqual([...REMINDER_NOTIFICATION_IDS]);
    expect(schedule).not.toHaveBeenCalled();
  });

  it("実行中に何度呼ばれても、終わった後の作り直しは1回にまとめる", async () => {
    await savePracticePhrase(makePhrase("p1"));

    await Promise.all([syncReminder(loadFromStorage), syncReminder(loadFromStorage), syncReminder(loadFromStorage)]);

    expect(getPermissionsAsync).toHaveBeenCalledTimes(2);
    expect(nextRequests()).toHaveLength(2);
  });

  it("実行中に設定がOFFになったら、最後の作り直しで予約を取り消した状態になる", async () => {
    await savePracticePhrase(makePhrase("p1"));
    let releasePermission: () => void = () => {};
    getPermissionsAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releasePermission = () => resolve(permission(true));
        }),
    );

    const first = syncReminder(loadFromStorage);
    await updateReminderSettings({ enabled: false });
    const second = syncReminder(loadFromStorage);
    releasePermission();
    await Promise.all([first, second]);

    expect(schedule).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(2 * REMINDER_NOTIFICATION_IDS.length);
  });

  it("取り消しが1件失敗しても3件とも予約し直し、失敗はgetLastSyncErrorに残す", async () => {
    await savePracticePhrase(makePhrase("p1"));
    cancel.mockRejectedValueOnce(new Error("cancel failed"));

    await syncReminder(loadFromStorage);

    expect(schedule.mock.calls.map(([request]) => request.identifier)).toEqual([...REMINDER_NOTIFICATION_IDS]);
    expect(getLastSyncError()).toEqual(new Error("cancel failed"));
  });

  it("フォローアップの予約が失敗しても、次のリマインドの予約は残る", async () => {
    await savePracticePhrase(makePhrase("p1"));
    schedule.mockResolvedValueOnce("ok").mockRejectedValueOnce(new Error("boom"));

    await syncReminder(loadFromStorage);

    expect(nextRequests()).toHaveLength(1);
    expect(getLastSyncError()).toEqual(new Error("boom"));
  });

  it("scheduleがrejectしても例外を投げず、失敗をgetLastSyncErrorで読み出せる", async () => {
    await savePracticePhrase(makePhrase("p1"));
    schedule.mockRejectedValueOnce(new Error("boom"));

    await expect(syncReminder(loadFromStorage)).resolves.toBeUndefined();

    expect(getLastSyncError()).not.toBeNull();
  });

  it("失敗の後に成功すればgetLastSyncErrorはnullに戻る", async () => {
    await savePracticePhrase(makePhrase("p1"));
    schedule.mockRejectedValueOnce(new Error("boom"));
    await syncReminder(loadFromStorage);

    await syncReminder(loadFromStorage);

    expect(getLastSyncError()).toBeNull();
  });
});

describe("getScheduledReminderFireAt", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
    getPermissionsAsync.mockResolvedValue(permission(true));
    await updateReminderSettings({ enabled: true });
    await savePracticePhrase(makePhrase("p1"));
  });

  /** syncReminderで予約した内容を、OSが返す形のtriggerに差し替えて読み出し結果に流す */
  async function scheduleAndReturnAs(trigger: (fireAt: Date) => unknown) {
    await syncReminder(loadFromStorage);
    const { identifier, content, trigger: input } = schedule.mock.calls[0][0];
    getAllScheduled.mockResolvedValue([{ identifier, content, trigger: trigger(input.date) }]);
    return input.date as Date;
  }

  it("Android の形状（type: date, value）でも予約した日時を返す", async () => {
    const fireAt = await scheduleAndReturnAs((d) => ({
      type: "date",
      value: d.getTime(),
      repeats: false,
      channelId: "practice-reminder",
    }));

    expect(await getScheduledReminderFireAt()).toEqual(fireAt);
  });

  it("iOS の形状（type: timeInterval, 相対秒）でも予約した日時を返す", async () => {
    const fireAt = await scheduleAndReturnAs((d) => ({
      type: "timeInterval",
      seconds: Math.round((d.getTime() - Date.now()) / 1000),
      repeats: false,
    }));

    expect(await getScheduledReminderFireAt()).toEqual(fireAt);
  });

  it("予約が無い、または identifier が違うときは null", async () => {
    getAllScheduled.mockResolvedValue([]);
    expect(await getScheduledReminderFireAt()).toBeNull();

    getAllScheduled.mockResolvedValue([
      { identifier: "other", content: { data: { fireAt: Date.now() } }, trigger: null },
    ]);
    expect(await getScheduledReminderFireAt()).toBeNull();
  });

  it.each([
    ["fireAt が無い旧予約", { type: "practice-reminder", phraseId: "p1" }],
    ["NaN", { type: "practice-reminder", phraseId: "p1", fireAt: Number.NaN }],
    ["文字列", { type: "practice-reminder", phraseId: "p1", fireAt: "2026-10-20" }],
    ["data 自体が無い", undefined],
  ])("%s のときは例外を出さず null", async (_label, data) => {
    getAllScheduled.mockResolvedValue([
      { identifier: REMINDER_NOTIFICATION_ID, content: { data }, trigger: { type: "date", value: 0 } },
    ]);

    await expect(getScheduledReminderFireAt()).resolves.toBeNull();
  });
});

describe("getReminderPermission", () => {
  const { NOT_DETERMINED, DENIED, AUTHORIZED, PROVISIONAL } = Notifications.IosAuthorizationStatus;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    [
      "iOS NOT_DETERMINED",
      { granted: false, canAskAgain: true, status: "undetermined", ios: { status: NOT_DETERMINED } },
      { granted: false, canAskAgain: true, undetermined: true },
    ],
    [
      "iOS DENIED",
      { granted: false, canAskAgain: false, status: "denied", ios: { status: DENIED } },
      { granted: false, canAskAgain: false, undetermined: false },
    ],
    [
      "iOS PROVISIONAL",
      { granted: false, canAskAgain: true, status: "undetermined", ios: { status: PROVISIONAL } },
      { granted: true, canAskAgain: true, undetermined: false },
    ],
    [
      "iOS AUTHORIZED",
      { granted: true, canAskAgain: true, status: "granted", ios: { status: AUTHORIZED } },
      { granted: true, canAskAgain: true, undetermined: false },
    ],
    [
      "Android でまだ依頼できる",
      { granted: false, canAskAgain: true, status: "undetermined" },
      { granted: false, canAskAgain: true, undetermined: true },
    ],
    [
      "Android でもう依頼できない",
      { granted: false, canAskAgain: false, status: "denied" },
      { granted: false, canAskAgain: false, undetermined: false },
    ],
  ])("%s", async (_label, status, expected) => {
    getPermissionsAsync.mockResolvedValue(status);

    await expect(getReminderPermission()).resolves.toEqual(expected);
  });
});

describe.each(["android", "ios"] as const)("%s での通知許可と予約のチャンネル", (os) => {
  const originalOS = Platform.OS;

  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
    Platform.OS = os;
    getPermissionsAsync.mockResolvedValue(permission(true));
    await updateReminderSettings({ enabled: true });
  });

  afterEach(() => {
    Platform.OS = originalOS;
  });

  const undetermined = { granted: false, canAskAgain: true, status: "undetermined" };

  it("依頼して拒否されたら false を返す", async () => {
    getPermissionsAsync.mockResolvedValue(undetermined);
    requestPermissionsAsync.mockResolvedValue({ ...permission(false), canAskAgain: false });

    await expect(ensureReminderPermission()).resolves.toBe(false);
    expect(requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it("許可済みなら依頼せず true を返す", async () => {
    await expect(ensureReminderPermission()).resolves.toBe(true);
    expect(requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("拒否済みでもう依頼できないなら、依頼せず false を返す", async () => {
    getPermissionsAsync.mockResolvedValue({ ...permission(false), canAskAgain: false });

    await expect(ensureReminderPermission()).resolves.toBe(false);
    expect(requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("許可の依頼ではバナーと音を求める", async () => {
    getPermissionsAsync.mockResolvedValue(undetermined);
    requestPermissionsAsync.mockResolvedValue(permission(true));

    await ensureReminderPermission();

    expect(requestPermissionsAsync).toHaveBeenCalledWith({
      ios: { allowAlert: true, allowSound: true },
    });
  });

  if (os === "android") {
    it("許可を依頼する前に「練習リマインド」チャンネルを作る", async () => {
      getPermissionsAsync.mockResolvedValue(undetermined);
      requestPermissionsAsync.mockResolvedValue(permission(true));

      await expect(ensureReminderPermission()).resolves.toBe(true);

      expect(setNotificationChannel).toHaveBeenCalledWith(
        "practice-reminder",
        expect.objectContaining({ name: "練習リマインド" }),
      );
      expect(requestPermissionsAsync).toHaveBeenCalledTimes(1);
      expect(setNotificationChannel.mock.invocationCallOrder[0]).toBeLessThan(
        requestPermissionsAsync.mock.invocationCallOrder[0],
      );
    });

    it("予約は「練習リマインド」チャンネルを作ってからそのチャンネル宛てにする", async () => {
      await savePracticePhrase(makePhrase("p1"));

      await syncReminder(loadFromStorage);

      expect(nextRequests()).toHaveLength(1);
      expect(schedule.mock.calls[0][0].trigger.channelId).toBe("practice-reminder");
      expect(setNotificationChannel).toHaveBeenCalledWith("practice-reminder", expect.anything());
      expect(setNotificationChannel.mock.invocationCallOrder[0]).toBeLessThan(
        schedule.mock.invocationCallOrder[0],
      );
    });
  } else {
    it("許可の依頼でも予約でもチャンネルを作らない", async () => {
      getPermissionsAsync.mockResolvedValueOnce(undetermined);
      requestPermissionsAsync.mockResolvedValue(permission(true));
      await savePracticePhrase(makePhrase("p1"));

      await ensureReminderPermission();
      await syncReminder(loadFromStorage);

      expect(requestPermissionsAsync).toHaveBeenCalledTimes(1);
      expect(nextRequests()).toHaveLength(1);
      expect(setNotificationChannel).not.toHaveBeenCalled();
    });
  }
});
