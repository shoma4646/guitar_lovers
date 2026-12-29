import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ReactNode } from "react";
import { Alert, type AlertButton } from "react-native";
import * as Notifications from "expo-notifications";
import * as fc from "fast-check";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import {
  STORAGE_KEYS,
  phraseAttemptsKey,
  recordPhraseResult,
  savePracticePhrase,
  savePracticeSession,
  updateReminderSettings,
} from "@/shared/services/storage";
import { useArchivePracticePhrase } from "@/features/practice/api/useArchivePracticePhrase";
import { useDeletePracticePhrase } from "@/features/practice/api/useDeletePracticePhrase";
import { useRecordPhraseResult } from "@/features/practice/api/useRecordPhraseResult";
import { useUndoPhraseResult } from "@/features/practice/api/useUndoPhraseResult";
import { useSavePracticePhrase } from "@/features/practice/api/useSavePracticePhrase";
import { useUpdatePracticePhrase } from "@/features/practice/api/useUpdatePracticePhrase";
import { useDeletePracticeSession } from "@/features/progress/api/useDeletePracticeSession";
import { useSavePracticeSession } from "@/features/progress/api/useSavePracticeSession";
import { createCachedReminderInputsLoader } from "@/features/reminder/api/cachedReminderInputs";
import { useRetryReminderSync } from "@/features/reminder/api/useRetryReminderSync";
import { useUpdateReminderSettings } from "@/features/reminder/api/useUpdateReminderSettings";
import { ReminderBridge } from "@/features/reminder/components/ReminderBridge";
import { useReminderPermissionPrompt } from "@/features/reminder/hooks/useReminderPermissionPrompt";
import { loadReminderPlans } from "@/features/reminder/services/reminderScheduler";
import { useSaveTunerSettings } from "@/features/tuner/api/useSaveTunerSettings";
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
const cancel = Notifications.cancelScheduledNotificationAsync as jest.Mock;

/** 次のリマインドの予約だけを古い順に返す（フォローアップを除く） */
const nextRequests = () =>
  schedule.mock.calls.map(([request]) => request).filter((request) => request.identifier === "practice-reminder");

const NOW = new Date(2026, 8, 16, 9, 0);
const PRACTICE_DATA_KEYS: string[] = [
  STORAGE_KEYS.PRACTICE_PHRASES,
  phraseAttemptsKey(NOW.toISOString()),
  STORAGE_KEYS.PRACTICE_SESSIONS,
];

function makePhrase(id: string): PracticePhrase {
  return {
    id,
    videoId: "abc123def45",
    videoTitle: "テスト動画",
    name: `フレーズ${id}`,
    startSec: 10,
    endSec: 20,
    initialBpm: 90,
    targetBpm: 120,
    playbackRate: 1,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
  };
}

function practiceDataReads(): string[] {
  return (AsyncStorage.getItem as jest.Mock).mock.calls
    .map(([key]) => key as string)
    .filter((key) => PRACTICE_DATA_KEYS.includes(key));
}

/** 練習データをキャッシュに載せる（画面は開いていないので、購読しているqueryは無い） */
async function fillCache(queryClient: QueryClient) {
  await createCachedReminderInputsLoader(queryClient)();
}

/** 端末の保存値だけから計算した、予約されるべき内容 */
async function expectedFromStorage() {
  const [plan] = await loadReminderPlans(
    createCachedReminderInputsLoader(createTestQueryClient()),
  );
  return plan === undefined ? null : { date: plan.fireAt, body: plan.body, phraseId: plan.data.phraseId };
}

/** 最後に取り消した後の予約の内容（予約が無ければnull） */
function currentReservation() {
  const lastCancel = cancel.mock.invocationCallOrder.at(-1) ?? 0;
  const lastSchedule = schedule.mock.invocationCallOrder.at(-1) ?? 0;
  if (lastSchedule < lastCancel) return null;
  const request = nextRequests().at(-1);
  return (
    request && {
      date: request.trigger.date,
      body: request.content.body,
      phraseId: request.content.data.phraseId,
    }
  );
}

function renderMutations(queryClient: QueryClient, { withBridge = false } = {}) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      {withBridge && <ReminderBridge />}
      {children}
    </QueryClientProvider>
  );
  return renderHook(
    () => ({
      save: useSavePracticePhrase(),
      update: useUpdatePracticePhrase(),
      archive: useArchivePracticePhrase(),
      remove: useDeletePracticePhrase(),
      record: useRecordPhraseResult(),
      undo: useUndoPhraseResult(),
      saveSession: useSavePracticeSession(),
      removeSession: useDeletePracticeSession(),
      updateSettings: useUpdateReminderSettings(),
      retry: useRetryReminderSync(),
      saveTuner: useSaveTunerSettings(),
      prompt: useReminderPermissionPrompt(),
    }),
    { wrapper },
  );
}

async function flush() {
  for (let i = 0; i < 20; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

let queryClient: QueryClient;

beforeEach(async () => {
  // 日付だけを固定し、待ち合わせに使うタイマーは本物のまま動かす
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
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
    granted: true,
    canAskAgain: true,
    status: "granted",
  });
  queryClient = createTestQueryClient();
});

afterEach(() => {
  queryClient.clear();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("リマインド時刻の変更での予約の作り直し", () => {
  beforeEach(async () => {
    await savePracticePhrase(makePhrase("p1"));
    await recordPhraseResult({
      id: "a1",
      phraseId: "p1",
      date: new Date(2026, 8, 15, 21, 0).toISOString(),
      bpm: 95,
      result: "ok",
    });
    await updateReminderSettings({ enabled: true, timeOverride: { hour: 20, minute: 0 } });
    await fillCache(queryClient);
    (AsyncStorage.getItem as jest.Mock).mockClear();
  });

  it("キャッシュ済みなら練習データを端末から読まず、保存後の時刻で予約する", async () => {
    const { result } = renderMutations(queryClient);

    await act(async () => {
      await result.current.updateSettings.mutateAsync({ timeOverride: { hour: 20, minute: 30 } });
    });

    expect(practiceDataReads()).toEqual([]);
    expect(currentReservation()?.date).toEqual(new Date(2026, 8, 16, 20, 30));
  });

  it("「もう一度予約する」も、キャッシュ済みなら練習データを端末から読まない", async () => {
    const { result } = renderMutations(queryClient);

    await act(async () => {
      await result.current.retry.mutateAsync();
    });

    expect(practiceDataReads()).toEqual([]);
    expect(currentReservation()?.date).toEqual(new Date(2026, 8, 16, 20, 0));
  });

  it("練習結果の保存と同時に時刻を変えても、最後の予約は両方を反映する", async () => {
    const { result } = renderMutations(queryClient, { withBridge: true });
    await flush();

    await act(async () => {
      await Promise.all([
        result.current.record.mutateAsync({
          id: "today",
          phraseId: "p1",
          date: NOW.toISOString(),
          bpm: 110,
          result: "ok",
        }),
        result.current.updateSettings.mutateAsync({ timeOverride: { hour: 21, minute: 0 } }),
      ]);
    });
    await flush();

    expect(currentReservation()?.date).toEqual(new Date(2026, 8, 17, 21, 0));
    expect(currentReservation()).toEqual(await expectedFromStorage());
  });

  it("今日の誤った卒業の記録を取り消すと、記録する前と同じ予約に戻る", async () => {
    await savePracticePhrase({ ...makePhrase("p2"), initialBpm: 90, createdAt: "2026-09-02T00:00:00.000Z" });
    const { result } = renderMutations(queryClient, { withBridge: true });
    await flush();
    const attempt = { id: "wrong", phraseId: "p2", date: NOW.toISOString(), bpm: 125, result: "ok" as const };
    await act(async () => {
      await queryClient.invalidateQueries();
      await result.current.retry.mutateAsync();
    });
    await flush();
    const beforeRecord = currentReservation();
    await act(async () => {
      await result.current.record.mutateAsync(attempt);
    });
    await flush();
    expect(currentReservation()).not.toEqual(beforeRecord);

    await act(async () => {
      await result.current.undo.mutateAsync(attempt);
    });
    await flush();

    expect(currentReservation()).toEqual(beforeRecord);
  });

  it("チューナーのプリセットを変えても、予約を取り消さない", async () => {
    const { result } = renderMutations(queryClient, { withBridge: true });
    await flush();
    expect(cancel).toHaveBeenCalled();
    cancel.mockClear();
    schedule.mockClear();

    await act(async () => {
      await result.current.saveTuner.mutateAsync({ preset: "dropD" });
    });
    await flush();

    expect(cancel).not.toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
  });
});

describe("通知許可の直後の予約の作り直し", () => {
  async function acceptPrompt(prompt: () => Promise<void>) {
    await act(() => prompt());
    const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)?.[2] as AlertButton[];
    act(() => buttons.find((b) => b.text === "通知を受け取る")?.onPress?.());
    await waitFor(() => expect(nextRequests()).toHaveLength(1));
  }

  it("キャッシュ済みなら練習データを端末から読まずに予約する", async () => {
    await savePracticePhrase(makePhrase("p1"));
    await fillCache(queryClient);
    const { result } = renderMutations(queryClient);
    (AsyncStorage.getItem as jest.Mock).mockClear();

    await acceptPrompt(result.current.prompt);

    expect(practiceDataReads()).toEqual([]);
    expect(currentReservation()?.phraseId).toBe("p1");
  });

  it("直前に保存したフレーズは、無効化済みのフレーズ一覧だけを取り直して予約に含める", async () => {
    await fillCache(queryClient);
    const { result } = renderMutations(queryClient);
    await act(async () => {
      await result.current.save.mutateAsync(makePhrase("new"));
    });
    (AsyncStorage.getItem as jest.Mock).mockClear();

    await acceptPrompt(result.current.prompt);

    expect(practiceDataReads()).toEqual([STORAGE_KEYS.PRACTICE_PHRASES]);
    expect(currentReservation()?.phraseId).toBe("new");
  });
});

describe("練習データを書き換えた後の時刻変更", () => {
  type Mutations = ReturnType<typeof renderMutations>["result"]["current"];

  const TODAY_ATTEMPT = {
    id: "today",
    phraseId: "p1",
    date: NOW.toISOString(),
    bpm: 95,
    result: "ok" as const,
  };
  const TODAY_SESSION = { id: "s1", date: NOW.toISOString(), duration: 600 };
  const savePhrase = () => savePracticePhrase(makePhrase("p1"));

  it.each<[string, () => Promise<unknown>, (m: Mutations) => Promise<unknown>]>([
    ["フレーズの保存", async () => {}, (m) => m.save.mutateAsync(makePhrase("p1"))],
    [
      "フレーズの更新",
      savePhrase,
      (m) => m.update.mutateAsync({ id: "p1", patch: { name: "サビ" } }),
    ],
    ["フレーズのアーカイブ", savePhrase, (m) => m.archive.mutateAsync("p1")],
    ["フレーズの削除", savePhrase, (m) => m.remove.mutateAsync("p1")],
    ["結果の記録", savePhrase, (m) => m.record.mutateAsync(TODAY_ATTEMPT)],
    ["セッションの保存", savePhrase, (m) => m.saveSession.mutateAsync(TODAY_SESSION)],
    [
      "セッションの削除",
      async () => {
        await savePhrase();
        await savePracticeSession(TODAY_SESSION);
      },
      (m) => m.removeSession.mutateAsync("s1"),
    ],
  ])("%sの後に時刻を変えると、書き換えた後のデータで予約する", async (_label, given, write) => {
    const settings = { enabled: true, timeOverride: { hour: 20, minute: 0 } } as const;
    await updateReminderSettings(settings);
    await given();
    await fillCache(queryClient);
    const beforeWrite = await expectedFromStorage();
    const { result } = renderMutations(queryClient);

    await act(async () => {
      await write(result.current);
      await result.current.updateSettings.mutateAsync(settings);
    });

    const afterWrite = await expectedFromStorage();
    expect(afterWrite).not.toEqual(beforeWrite);
    expect(currentReservation()).toEqual(afterWrite);
  });

  const phraseId = fc.constantFrom("p1", "p2", "p3");
  const sessionId = fc.constantFrom("s1", "s2");
  const pastDate = fc
    .record({ day: fc.integer({ min: 1, max: 16 }), hour: fc.integer({ min: 0, max: 8 }) })
    .map(({ day, hour }) => new Date(2026, 8, day, hour).toISOString());

  const operation: fc.Arbitrary<(m: Mutations, index: number) => Promise<unknown>> = fc.oneof(
    phraseId.map((id) => (m: Mutations, i: number) =>
      m.save.mutateAsync({ ...makePhrase(`${id}-${i}`), name: `追加${i}` }),
    ),
    fc
      .record({ id: phraseId, targetBpm: fc.integer({ min: 100, max: 160 }) })
      .map(({ id, targetBpm }) => (m: Mutations) => m.update.mutateAsync({ id, patch: { targetBpm } })),
    phraseId.map((id) => (m: Mutations) => m.archive.mutateAsync(id)),
    phraseId.map((id) => (m: Mutations) => m.remove.mutateAsync(id)),
    fc
      .record({
        phraseId,
        date: pastDate,
        bpm: fc.integer({ min: 60, max: 160 }),
        result: fc.constantFrom("ok" as const, "ng" as const),
      })
      .map((attempt) => (m: Mutations, i: number) =>
        m.record.mutateAsync({ id: `a${i}`, ...attempt }),
      ),
    fc
      .record({ id: sessionId, date: pastDate })
      .map((session) => (m: Mutations) => m.saveSession.mutateAsync({ ...session, duration: 600 })),
    sessionId.map((id) => (m: Mutations) => m.removeSession.mutateAsync(id)),
  );

  it("どんな順で書き換えた後でも、予約は端末の保存値だけから計算した内容と一致する", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(operation, { minLength: 1, maxLength: 5 }),
        fc.integer({ min: 0, max: 23 }),
        async (operations, hour) => {
          await AsyncStorage.clear();
          cancel.mockClear();
          schedule.mockClear();
          for (const id of ["p1", "p2", "p3"]) await savePracticePhrase(makePhrase(id));
          await savePracticeSession({ id: "s1", date: NOW.toISOString(), duration: 600 });
          await updateReminderSettings({ enabled: true });
          const client = createTestQueryClient();
          await fillCache(client);
          const { result, unmount } = renderMutations(client);

          await act(async () => {
            for (const [i, run] of operations.entries()) {
              // 削除済みフレーズへの記録は失敗するが、その後の予約も保存値と一致していなければならない
              await run(result.current, i).catch(() => {});
            }
            await result.current.updateSettings.mutateAsync({ timeOverride: { hour, minute: 0 } });
          });

          expect(currentReservation()).toEqual(await expectedFromStorage());
          unmount();
          client.clear();
        },
      ),
      { numRuns: 40 },
    );
  });
});
