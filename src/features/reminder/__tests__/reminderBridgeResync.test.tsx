import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState, type AppStateStatus } from "react-native";
import * as Notifications from "expo-notifications";
import type { NotificationRequestInput } from "expo-notifications";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react-native";
import { createAppQueryClient } from "@/shared/lib/createAppQueryClient";
import {
  savePracticePhrase,
  updateReminderSettings,
} from "@/shared/services/storage";
import { useRecordPhraseResult } from "@/features/practice/api/useRecordPhraseResult";
import {
  useNextReminderPlan,
  type NextReminderPlan,
} from "@/features/reminder/api/useNextReminderPlan";
import { ReminderBridge } from "@/features/reminder/components/ReminderBridge";
import type { PracticePhrase } from "@/shared/types/models";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);
jest.mock("expo-notifications", () => ({
  getPermissionsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  useLastNotificationResponse: () => null,
  clearLastNotificationResponse: jest.fn(),
  DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
  IosAuthorizationStatus: { NOT_DETERMINED: 0, DENIED: 1, AUTHORIZED: 2, PROVISIONAL: 3 },
  AndroidImportance: { DEFAULT: 5 },
  SchedulableTriggerInputTypes: { DATE: "date" },
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ navigate: jest.fn() }) }));

const schedule = Notifications.scheduleNotificationAsync as jest.Mock;

/** 次のリマインドの予約だけを古い順に返す（フォローアップを除く） */
const nextRequests = () =>
  schedule.mock.calls.map(([request]) => request).filter((request) => request.identifier === "practice-reminder");

const PHRASE: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "テスト動画",
  name: "イントロのリフ",
  startSec: 10,
  endSec: 20,
  initialBpm: 100,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

const OPENED_AT = new Date(2026, 8, 16, 20, 50);
const TODAY_REMINDER = new Date(2026, 8, 16, 21, 0);
const TOMORROW_REMINDER = new Date(2026, 8, 17, 21, 0);

type Screen = {
  record: ReturnType<typeof useRecordPhraseResult>;
  nextPlan: NextReminderPlan | undefined;
};

function SettingsScreenProbe({ onRender }: { onRender: (screen: Screen) => void }) {
  onRender({ record: useRecordPhraseResult(), nextPlan: useNextReminderPlan().data });
  return null;
}

/** 読み込み・予約の作り直しがすべて終わるまで待つ */
async function settle(queryClient: QueryClient) {
  await waitFor(() => {
    expect(queryClient.isFetching()).toBe(0);
    expect(queryClient.isMutating()).toBe(0);
  });
  for (let i = 0; i < 20; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function lastScheduledDate(): Date | undefined {
  return nextRequests().at(-1)?.trigger.date;
}

describe("ReminderBridgeによる予約の作り直しと設定画面の更新", () => {
  let queryClient: QueryClient;
  let screen: Screen;
  let appStateListeners: ((state: AppStateStatus) => void)[];

  function sendAppState(state: AppStateStatus) {
    appStateListeners.forEach((listener) => listener(state));
  }

  beforeEach(async () => {
    // 日付だけを固定し、settleの待ち合わせに使うタイマーは本物のまま動かす
    jest.useFakeTimers({
      now: OPENED_AT,
      doNotFake: [
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
        "setImmediate",
        "clearImmediate",
        "nextTick",
        "queueMicrotask",
      ],
    });
    await AsyncStorage.clear();
    jest.clearAllMocks();
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      granted: true,
      canAskAgain: true,
      status: "granted",
    });

    const osScheduled = new Map<string, NotificationRequestInput>();
    (Notifications.cancelScheduledNotificationAsync as jest.Mock).mockImplementation(async (id: string) => {
      osScheduled.delete(id);
    });
    schedule.mockImplementation(async (request: NotificationRequestInput) => {
      osScheduled.set(request.identifier!, request);
      return request.identifier;
    });
    (Notifications.getAllScheduledNotificationsAsync as jest.Mock).mockImplementation(async () => [
      ...osScheduled.values(),
    ]);

    await savePracticePhrase(PHRASE);
    await updateReminderSettings({ enabled: true, timeOverride: { hour: 21, minute: 0 } });

    appStateListeners = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, fn) => {
      appStateListeners.push(fn as (state: AppStateStatus) => void);
      return { remove: jest.fn() } as ReturnType<typeof AppState.addEventListener>;
    });

    queryClient = createAppQueryClient();
    // gcタイマーが残るとjestが終了しないため、本番の既定値（staleTime）だけを引き継いでgcを止める
    const defaults = queryClient.getDefaultOptions();
    queryClient.setDefaultOptions({
      queries: { ...defaults.queries, gcTime: Infinity },
      mutations: { ...defaults.mutations, gcTime: Infinity },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <ReminderBridge />
        <SettingsScreenProbe onRender={(s) => (screen = s)} />
      </QueryClientProvider>,
    );
    await settle(queryClient);
    expect(lastScheduledDate()).toEqual(TODAY_REMINDER);
    await waitFor(() =>
      expect(screen.nextPlan).toEqual({ fireAt: TODAY_REMINDER, syncFailed: false }),
    );
    schedule.mockClear();
  });

  afterEach(() => {
    queryClient.clear();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("今日のリマインドが鳴った後に何も記録せず裏へ回すと、翌日の同じ時刻で予約し直す", async () => {
    jest.setSystemTime(new Date(2026, 8, 16, 21, 10));

    await act(async () => {
      sendAppState("background");
    });
    await settle(queryClient);

    expect(nextRequests()).toHaveLength(1);
    expect(lastScheduledDate()).toEqual(TOMORROW_REMINDER);
  });

  it("練習結果を記録して予約が翌日へ移ると、設定画面の次回予定も翌日に変わる", async () => {
    jest.setSystemTime(new Date(2026, 8, 16, 20, 55));

    await act(async () => {
      await screen.record.mutateAsync({
        id: "today",
        phraseId: "p1",
        date: new Date().toISOString(),
        bpm: 100,
        result: "ok",
      });
    });
    await settle(queryClient);

    expect(lastScheduledDate()).toEqual(TOMORROW_REMINDER);
    await waitFor(() =>
      expect(screen.nextPlan).toEqual({ fireAt: TOMORROW_REMINDER, syncFailed: false }),
    );
  });
});
