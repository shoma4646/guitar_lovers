import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, AppState, type AppStateStatus } from "react-native";
import * as Notifications from "expo-notifications";
import { QueryClientProvider, focusManager, type QueryClient } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react-native";
import { createAppQueryClient } from "@/shared/lib/createAppQueryClient";
import { connectQueryFocusToAppState } from "@/shared/lib/queryFocus";
import {
  STORAGE_KEYS,
  getReminderSettings,
  recordPhraseResult,
  savePracticePhrase,
  updateReminderSettings,
} from "@/shared/services/storage";
import { usePracticePhrases } from "@/features/practice/api/usePracticePhrases";
import { usePhraseAttempts } from "@/features/practice/api/usePhraseAttempts";
import { useRecordPhraseResult } from "@/features/practice/api/useRecordPhraseResult";
import { useArchivePracticePhrase } from "@/features/practice/api/useArchivePracticePhrase";
import { usePracticeSessions } from "@/features/progress/api/usePracticeSessions";
import { useSavePracticeSession } from "@/features/progress/api/useSavePracticeSession";
import { reminderQueryKeys } from "@/features/reminder/api/useReminderSettings";
import { useUpdateReminderSettings } from "@/features/reminder/api/useUpdateReminderSettings";
import { ReminderBridge } from "@/features/reminder/components/ReminderBridge";
import type { PracticePhrase } from "@/shared/types/models";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);
jest.mock("expo-notifications", () => ({
  getPermissionsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn().mockResolvedValue([]),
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
  initialBpm: 110,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

type Screen = {
  record: ReturnType<typeof useRecordPhraseResult>;
};

function PracticeScreenProbe({ onRender }: { onRender: (screen: Screen) => void }) {
  usePracticePhrases();
  usePhraseAttempts();
  usePracticeSessions();
  onRender({ record: useRecordPhraseResult() });
  return null;
}

function readsOf(key: string): number {
  return (AsyncStorage.getItem as jest.Mock).mock.calls.filter(([k]) => k === key || k.startsWith(`${key}:`)).length;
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

describe("端末内の練習データの読み込み回数", () => {
  let queryClient: QueryClient;
  let screen: Screen;
  let appStateListeners: ((state: AppStateStatus) => void)[];
  let disconnectFocus: () => void;

  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      granted: true,
      canAskAgain: true,
      status: "granted",
    });
    await savePracticePhrase(PHRASE);
    for (let i = 0; i < 5; i++) {
      await recordPhraseResult({
        id: `old${i}`,
        phraseId: "p1",
        date: `2026-09-0${i + 2}T00:00:00.000Z`,
        bpm: 100 + i,
        result: "ok",
      });
    }
    await updateReminderSettings({ enabled: true });

    appStateListeners = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, fn) => {
      appStateListeners.push(fn as (state: AppStateStatus) => void);
      return { remove: jest.fn() } as ReturnType<typeof AppState.addEventListener>;
    });
    disconnectFocus = connectQueryFocusToAppState();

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
        <PracticeScreenProbe onRender={(s) => (screen = s)} />
      </QueryClientProvider>,
    );
    await settle(queryClient);
    expect(schedule).toHaveBeenCalled();
    (AsyncStorage.getItem as jest.Mock).mockClear();
    schedule.mockClear();
  });

  afterEach(() => {
    disconnectFocus();
    queryClient.clear();
    focusManager.setFocused(undefined);
    jest.restoreAllMocks();
  });

  it("結果を1件記録して卒業しても、全練習記録は2回以下・全フレーズは4回以下しか読まない", async () => {
    await act(async () => {
      await screen.record.mutateAsync({
        id: "new",
        phraseId: "p1",
        date: "2026-09-10T00:00:00.000Z",
        bpm: 120,
        result: "ok",
      });
    });
    await settle(queryClient);

    expect(schedule).toHaveBeenCalled();
    expect(readsOf(STORAGE_KEYS.PHRASE_ATTEMPTS)).toBeLessThanOrEqual(2);
    expect(readsOf(STORAGE_KEYS.PRACTICE_PHRASES)).toBeLessThanOrEqual(4);
  });

  it("記録後に作り直した予約は、記録した結果を反映している", async () => {
    await act(async () => {
      await screen.record.mutateAsync({
        id: "new",
        phraseId: "p1",
        date: "2026-09-10T00:00:00.000Z",
        bpm: 118,
        result: "ok",
      });
    });
    await settle(queryClient);

    const lastBody: string = nextRequests().at(-1)?.content.body;
    expect(lastBody).toContain("118");
  });

  it("前面に戻ると予約は作り直すが、画面用の練習データは読み直さない", async () => {
    await act(async () => {
      appStateListeners.forEach((listener) => listener("background"));
    });
    await settle(queryClient);
    schedule.mockClear();
    (AsyncStorage.getItem as jest.Mock).mockClear();

    await act(async () => {
      appStateListeners.forEach((listener) => listener("active"));
    });
    await settle(queryClient);

    expect(focusManager.isFocused()).toBe(true);
    expect(nextRequests()).toHaveLength(1);
    expect(readsOf(STORAGE_KEYS.PRACTICE_PHRASES)).toBe(0);
    expect(readsOf(STORAGE_KEYS.PHRASE_ATTEMPTS)).toBe(0);
    expect(readsOf(STORAGE_KEYS.PRACTICE_SESSIONS)).toBe(0);
  });
});

describe("予約の作り直しは書き込んだ直後の値を読む", () => {
  // 日付だけを固定し、settleの待ち合わせに使うタイマーは本物のまま動かす
  const NOW = new Date(2026, 8, 16, 9, 0);
  const SECOND_PHRASE: PracticePhrase = {
    ...PHRASE,
    id: "p2",
    name: "サビのカッティング",
    createdAt: "2026-09-02T00:00:00.000Z",
    updatedAt: "2026-09-02T00:00:00.000Z",
  };

  type InputScreen = {
    archive: ReturnType<typeof useArchivePracticePhrase>;
    saveSession: ReturnType<typeof useSavePracticeSession>;
    updateSettings: ReturnType<typeof useUpdateReminderSettings>;
  };

  function ReminderInputsProbe({ onRender }: { onRender: (screen: InputScreen) => void }) {
    usePracticePhrases();
    usePhraseAttempts();
    usePracticeSessions();
    onRender({
      archive: useArchivePracticePhrase(),
      saveSession: useSavePracticeSession(),
      updateSettings: useUpdateReminderSettings(),
    });
    return null;
  }

  let queryClient: QueryClient;
  let screen: InputScreen;
  let appStateListeners: ((state: AppStateStatus) => void)[];
  const setItem = AsyncStorage.setItem as jest.Mock;
  const writeToStorage = setItem.getMockImplementation()!;

  function lastScheduled(): { date: Date; phraseId: string } | undefined {
    const request = nextRequests().at(-1);
    return request && { date: request.trigger.date, phraseId: request.content.data.phraseId };
  }

  beforeEach(async () => {
    jest.useFakeTimers({
      now: NOW,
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
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      granted: true,
      canAskAgain: true,
      status: "granted",
    });
    await savePracticePhrase(PHRASE);
    await savePracticePhrase(SECOND_PHRASE);
    await updateReminderSettings({ enabled: true, timeOverride: { hour: 20, minute: 0 } });

    appStateListeners = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, fn) => {
      appStateListeners.push(fn as (state: AppStateStatus) => void);
      return { remove: jest.fn() } as ReturnType<typeof AppState.addEventListener>;
    });

    queryClient = createAppQueryClient();
    const defaults = queryClient.getDefaultOptions();
    queryClient.setDefaultOptions({
      queries: { ...defaults.queries, gcTime: Infinity },
      mutations: { ...defaults.mutations, gcTime: Infinity },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <ReminderBridge />
        <ReminderInputsProbe onRender={(s) => (screen = s)} />
      </QueryClientProvider>,
    );
    await settle(queryClient);
    expect(lastScheduled()).toEqual({ date: new Date(2026, 8, 16, 20, 0), phraseId: "p1" });
    schedule.mockClear();
  });

  afterEach(() => {
    setItem.mockImplementation(writeToStorage);
    queryClient.clear();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("今日の1本をアーカイブした直後の予約は、次のフレーズを名指しする", async () => {
    await act(async () => {
      await screen.archive.mutateAsync("p1");
    });
    await settle(queryClient);

    expect(lastScheduled()?.phraseId).toBe("p2");
  });

  it("今日の練習セッションを保存した直後の予約は、翌日になる", async () => {
    await act(async () => {
      await screen.saveSession.mutateAsync({
        id: "s1",
        date: NOW.toISOString(),
        duration: 600,
      });
    });
    await settle(queryClient);

    expect(lastScheduled()?.date).toEqual(new Date(2026, 8, 17, 20, 0));
  });

  it("設定の保存が失敗した後に裏へ回ると、保存済みの設定（OFF）に従って予約しない", async () => {
    await updateReminderSettings({ enabled: false });
    await queryClient.fetchQuery({
      queryKey: reminderQueryKeys.settings,
      queryFn: getReminderSettings,
    });
    setItem.mockImplementation(async (key: string, value: string) => {
      if (key === STORAGE_KEYS.REMINDER_SETTINGS) throw new Error("disk full");
      return writeToStorage(key, value);
    });

    await act(async () => {
      await screen.updateSettings.mutateAsync({ enabled: true }).catch(() => {});
    });
    await settle(queryClient);
    expect(schedule).not.toHaveBeenCalled();

    await act(async () => {
      appStateListeners.forEach((listener) => listener("background"));
    });
    await settle(queryClient);

    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
  });

  it("設定の保存中に裏へ回り、その保存が失敗しても、保存済みの設定（OFF）に従って予約しない", async () => {
    await updateReminderSettings({ enabled: false });
    await queryClient.fetchQuery({
      queryKey: reminderQueryKeys.settings,
      queryFn: getReminderSettings,
    });
    let failWrite: () => void = () => {};
    setItem.mockImplementation((key: string, value: string) => {
      if (key !== STORAGE_KEYS.REMINDER_SETTINGS) return writeToStorage(key, value);
      return new Promise<void>((_resolve, reject) => {
        failWrite = () => reject(new Error("disk full"));
      });
    });

    let saving: Promise<unknown> = Promise.resolve();
    await act(async () => {
      saving = screen.updateSettings.mutateAsync({ enabled: true }).catch(() => {});
    });
    await waitFor(() =>
      expect(setItem).toHaveBeenCalledWith(STORAGE_KEYS.REMINDER_SETTINGS, expect.anything()),
    );
    await act(async () => {
      appStateListeners.forEach((listener) => listener("background"));
    });
    await act(async () => {
      failWrite();
      await saving;
    });
    await settle(queryClient);

    expect(schedule).not.toHaveBeenCalled();
  });
});
