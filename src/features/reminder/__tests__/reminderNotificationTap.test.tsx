import * as Notifications from "expo-notifications";
import type { NotificationResponse } from "expo-notifications";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Alert, type AlertButton } from "react-native";
import { act, render, waitFor } from "@testing-library/react-native";
import { ReminderBridge, startPhrasePracticeFromReminder } from "@/features/reminder/components/ReminderBridge";
import { REMINDER_DATA_TYPE } from "@/features/reminder/lib/planReminder";
import { getPhraseAttempts, getPracticePhrases } from "@/shared/services/storage";
import { registerOpenSheet } from "@/shared/lib/openSheets";
import { usePracticeStore } from "@/stores/practice";
import type { PracticePhrase } from "@/shared/types/models";

const DEFAULT_ACTION = "expo.modules.notifications.actions.DEFAULT";

let mockLastResponse: NotificationResponse | null = null;
const mockNavigate = jest.fn();

jest.mock("expo-notifications", () => ({
  useLastNotificationResponse: () => mockLastResponse,
  clearLastNotificationResponse: jest.fn(),
  DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ navigate: mockNavigate }) }));
jest.mock("@/shared/services/storage", () => ({
  getPracticePhrases: jest.fn(),
  getPhraseAttempts: jest.fn(),
}));
jest.mock("@/features/reminder/services/reminderScheduler", () => ({
  syncReminder: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/features/reminder/services/reminderSyncSubscription", () => ({
  subscribeReminderSync: jest.fn(() => () => {}),
}));

const clearLastResponse = Notifications.clearLastNotificationResponse as jest.Mock;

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

function response({
  actionIdentifier = DEFAULT_ACTION,
  data = { type: REMINDER_DATA_TYPE, phraseId: "p1" },
  identifier = "reminder-1",
  date = 1_790_000_000_000,
}: {
  actionIdentifier?: string;
  data?: Record<string, unknown>;
  identifier?: string;
  date?: number;
} = {}): NotificationResponse {
  return {
    actionIdentifier,
    notification: {
      date,
      request: { identifier, content: { data }, trigger: null },
    },
  } as unknown as NotificationResponse;
}

const initialState = usePracticeStore.getState();
let queryClient: QueryClient;

function bridge() {
  return (
    <QueryClientProvider client={queryClient}>
      <ReminderBridge />
    </QueryClientProvider>
  );
}

/** 練習開始の非同期処理（ストレージ読み込み）を流し切る */
async function flush() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLastResponse = null;
  usePracticeStore.setState({ ...initialState, isPracticeDraftSettled: true }, true);
  queryClient = new QueryClient();
  jest.mocked(getPracticePhrases).mockResolvedValue([PHRASE]);
  jest.mocked(getPhraseAttempts).mockResolvedValue([]);
});

afterEach(() => {
  queryClient.clear();
});

describe("リマインド通知のタップ", () => {
  it("通知をタップすると、OSに残った応答を消し、名指しのフレーズで練習を始めて練習タブへ移る", async () => {
    mockLastResponse = response();
    render(bridge());

    await waitFor(() => {
      expect(usePracticeStore.getState().activePhrasePractice?.phrase.id).toBe("p1");
    });
    expect(clearLastResponse).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith("/(tabs)/practice");
  });

  it("同じ応答（同じidentifierとdate）で再描画しても、練習は始め直さず回数を保つ", async () => {
    mockLastResponse = response();
    const { rerender } = render(bridge());
    await waitFor(() => {
      expect(usePracticeStore.getState().activePhrasePractice?.phrase.id).toBe("p1");
    });
    act(() => {
      usePracticeStore.getState().incrementCompletedReps();
    });

    mockLastResponse = response();
    rerender(bridge());
    await flush();

    expect(usePracticeStore.getState().activePhrasePractice?.completedReps).toBe(1);
    expect(getPracticePhrases).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(clearLastResponse).toHaveBeenCalledTimes(1);
  });

  it("タップ以外の操作（通知の削除など）の応答では何もしない", async () => {
    mockLastResponse = response({ actionIdentifier: "expo.modules.notifications.actions.DISMISSED" });
    render(bridge());
    await flush();

    expect(usePracticeStore.getState().activePhrasePractice).toBeNull();
    expect(getPracticePhrases).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(clearLastResponse).not.toHaveBeenCalled();
  });

  it("リマインド以外の通知のタップでは何もしない", async () => {
    mockLastResponse = response({ data: { type: "other", phraseId: "p1" } });
    render(bridge());
    await flush();

    expect(usePracticeStore.getState().activePhrasePractice).toBeNull();
    expect(getPracticePhrases).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(clearLastResponse).not.toHaveBeenCalled();
  });

  it("応答が無い通常起動では何もしない", async () => {
    render(bridge());
    await flush();

    expect(usePracticeStore.getState().activePhrasePractice).toBeNull();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(clearLastResponse).not.toHaveBeenCalled();
  });
});

describe("練習中のリマインド通知のタップ", () => {
  const OTHER: PracticePhrase = { ...PHRASE, id: "p2", name: "サビ", startSec: 30, endSec: 40 };
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.mocked(getPracticePhrases).mockResolvedValue([PHRASE, OTHER]);
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  const store = () => usePracticeStore.getState();
  const practiceThreeReps = (phrase: PracticePhrase) => {
    store().startPhrasePractice(phrase, 100 as Parameters<ReturnType<typeof store>["startPhrasePractice"]>[1]);
    for (let i = 0; i < 3; i++) store().incrementCompletedReps();
  };
  const press = (text: string) => {
    const buttons = alertSpy.mock.calls.at(-1)?.[2] as AlertButton[];
    act(() => buttons.find((button) => button.text === text)?.onPress?.());
  };

  it("練習中のフレーズの通知なら、回数・開始時刻・BPMを変えずに練習タブへ戻る", async () => {
    practiceThreeReps(PHRASE);
    store().setMetronomeBpm(92);
    const before = store().activePhrasePractice;

    mockLastResponse = response();
    render(bridge());
    await flush();

    expect(store().activePhrasePractice).toBe(before);
    expect(store().metronomeBpm).toBe(92);
    expect(alertSpy).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith("/(tabs)/practice");
  });

  it("最後に記録したときの再生速度で始める", async () => {
    jest.mocked(getPhraseAttempts).mockResolvedValue([
      { id: "a1", phraseId: "p1", date: new Date().toISOString(), bpm: 80, result: "ng", playbackRate: 0.5 },
    ]);
    mockLastResponse = response();
    render(bridge());
    await flush();

    expect(store().activePhrasePractice?.phrase.id).toBe("p1");
    expect(store().playbackRate).toBe(0.5);
  });

  it("別のフレーズを3回弾いていたら、消さずに確認を出し、「切り替える」で初めて始める", async () => {
    practiceThreeReps(OTHER);

    mockLastResponse = response();
    render(bridge());
    await flush();

    expect(mockNavigate).toHaveBeenCalledWith("/(tabs)/practice");
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(store().activePhrasePractice).toMatchObject({ phrase: { id: "p2" }, completedReps: 3 });

    press("キャンセル");
    expect(store().activePhrasePractice).toMatchObject({ phrase: { id: "p2" }, completedReps: 3 });

    press("切り替える");
    expect(store().activePhrasePractice).toMatchObject({ phrase: { id: "p1" }, completedReps: 0 });
  });

  it("確認で「記録する」を選ぶと、前の練習を残したまま記録シートを開く依頼を出す", async () => {
    practiceThreeReps(OTHER);
    mockLastResponse = response();
    render(bridge());
    await flush();

    press("記録する");

    expect(store().activePhrasePractice).toMatchObject({ phrase: { id: "p2" }, completedReps: 3 });
    expect(store().resultEntryRequest).toBe("ready");
  });

  it("前の日に始めたままの同じフレーズなら、昨日の回数と目標を引き継がず確認してから始め直す", async () => {
    practiceThreeReps(PHRASE);
    const practice = store().activePhrasePractice!;
    store().setActivePhrasePractice({ ...practice, startedAt: practice.startedAt - 24 * 60 * 60 * 1000 });
    mockLastResponse = response();
    render(bridge());
    await flush();

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(store().activePhrasePractice?.completedReps).toBe(3);
    press("切り替える");
    expect(store().activePhrasePractice?.completedReps).toBe(0);
  });

  it("確認が重なったら、古い確認の「切り替える」では練習を変えない（弾いていないフレーズに記録させない）", async () => {
    practiceThreeReps(OTHER);
    await startPhrasePracticeFromReminder("p1");
    const outdated = alertSpy.mock.calls[0][2] as AlertButton[];
    await startPhrasePracticeFromReminder("p1");
    expect(alertSpy).toHaveBeenCalledTimes(2);

    press("記録する");
    outdated.find((b) => b.text === "切り替える")?.onPress?.();

    expect(store().activePhrasePractice).toMatchObject({ phrase: { id: "p2" }, completedReps: 3 });
  });

  it("シートを開いたままなら、閉じ終わってから確認を出す", async () => {
    practiceThreeReps(OTHER);
    const close = jest.fn();
    const dismissed = registerOpenSheet({ hasTouchedInput: () => false, close });
    mockLastResponse = response();
    render(bridge());
    await flush();

    expect(close).toHaveBeenCalledTimes(1);
    expect(alertSpy).not.toHaveBeenCalled();

    dismissed();
    await flush();
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it("通知から起動したときは、練習の続きが戻るのを待ってから始める", async () => {
    usePracticeStore.setState({ isPracticeDraftSettled: false });
    mockLastResponse = response();
    render(bridge());
    await flush();
    expect(store().activePhrasePractice).toBeNull();

    act(() => {
      practiceThreeReps(PHRASE);
      store().markPracticeDraftSettled();
    });
    await flush();

    expect(store().activePhrasePractice).toMatchObject({ phrase: { id: "p1" }, completedReps: 3 });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });
});
