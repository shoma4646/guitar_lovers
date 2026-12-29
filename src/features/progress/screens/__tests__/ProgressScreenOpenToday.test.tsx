import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { practiceDateOf } from "@/shared/lib/practiceDay";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { Profiler } from "react";
import { Alert } from "react-native";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import { TodayPickCard } from "@/features/practice/components/TodayPickCard";
import { usePracticeStore } from "@/stores/practice";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import { ProgressScreen } from "../ProgressScreen";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
jest.mock("@/shared/components/molecules/ScreenFrame", () => ({
  ScreenFrame: ({ children }: { children: React.ReactNode }) => children,
}));
const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

function yesterdayNoon(): Date {
  const today = practiceDateOf(new Date());
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1, 12);
}

const mockPhrase: PracticePhrase = {
  id: "p1",
  videoId: "dQw4w9WgXcQ",
  videoTitle: "video",
  name: "イントロ",
  startSec: 0,
  endSec: 10,
  initialBpm: 80,
  targetBpm: 160,
  playbackRate: 1,
  createdAt: "2026-11-01T03:00:00.000Z",
  updatedAt: "2026-11-01T03:00:00.000Z",
};

// 前日に到達BPM 100 で弾けたので、今日の目標は 105
const YESTERDAY_OK: PhraseAttempt[] = [
  { id: "a1", phraseId: "p1", date: yesterdayNoon().toISOString(), bpm: 100, result: "ok", playbackRate: 0.75 },
];

let mockAttempts = YESTERDAY_OK;

jest.mock("@/shared/services/storage", () => ({
  getPracticeSessions: jest.fn(async () => []),
  getPhraseAttempts: jest.fn(async () => mockAttempts),
  getPracticePhrases: jest.fn(async () => [mockPhrase]),
  savePracticeSession: jest.fn(async () => undefined),
  deletePracticeSession: jest.fn(async () => undefined),
  StorageValidationError: class StorageValidationError extends Error {},
}));

const initialState = usePracticeStore.getState();
let client: QueryClient | undefined;
let alertSpy: jest.SpyInstance;

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
  mockPush.mockClear();
  mockAttempts = YESTERDAY_OK;
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

afterEach(() => {
  alertSpy.mockRestore();
  client?.clear();
  client = undefined;
});

async function renderProgressWithTodayPickCard() {
  client = createTestQueryClient();
  render(
    <QueryClientProvider client={client}>
      <TodayPickCard onEditPhrase={jest.fn()} onStartPhrase={jest.fn()} onTryPreset={jest.fn()} onOpenAddVideo={jest.fn()} />
      <ProgressScreen />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(client?.isFetching()).toBe(0));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function pressOpenToday() {
  fireEvent.press(screen.getByRole("button", { name: /今日の1本を開く/ }));
}

describe("進捗タブの「今日の1本を開く」", () => {
  it("今日の1本カードに出ている今日の目標BPM（前回の到達BPM+5）でメトロノームを始める", async () => {
    await renderProgressWithTodayPickCard();
    expect(screen.getByText("105 BPM")).toBeTruthy();

    pressOpenToday();

    const state = usePracticeStore.getState();
    expect(state.activePhrasePractice?.phrase.id).toBe("p1");
    expect(state.activePhrasePractice?.goalBpm).toBe(105);
    expect(state.metronomeBpm).toBe(105);
    expect(state.playbackRate).toBe(0.75);
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/practice");
  });

  it("同じフレーズを練習中なら、確認を出さず回数も0に戻さずに練習タブへ戻るだけにする", async () => {
    act(() => {
      const store = usePracticeStore.getState();
      store.startPhrasePractice(mockPhrase, todayGoalBpm(105));
      store.incrementCompletedReps();
      store.incrementCompletedReps();
    });
    await renderProgressWithTodayPickCard();

    pressOpenToday();

    expect(alertSpy).not.toHaveBeenCalled();
    expect(usePracticeStore.getState().activePhrasePractice?.completedReps).toBe(2);
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/practice");
  });

  it("別のフレーズを回数付きで練習中なら、切り替える前に確認を出す", async () => {
    act(() => {
      const store = usePracticeStore.getState();
      store.startPhrasePractice({ ...mockPhrase, id: "p2", name: "サビ" }, todayGoalBpm(90));
      store.incrementCompletedReps();
    });
    await renderProgressWithTodayPickCard();

    pressOpenToday();

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(usePracticeStore.getState().activePhrasePractice?.phrase.id).toBe("p2");
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("練習中に「+1回」を何度押しても、進捗タブは描き直さない", async () => {
    let commits = 0;
    client = createTestQueryClient();
    render(
      <QueryClientProvider client={client}>
        <Profiler id="progress" onRender={() => commits++}>
          <ProgressScreen />
        </Profiler>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(client?.isFetching()).toBe(0));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    act(() => usePracticeStore.getState().startPhrasePractice(mockPhrase, todayGoalBpm(105)));
    const commitsBeforeReps = commits;

    for (let i = 0; i < 5; i++) {
      act(() => {
        usePracticeStore.getState().incrementCompletedReps();
      });
    }

    expect(commits).toBe(commitsBeforeReps);
  });
});

describe("進捗タブの下端のボタン（今日の分を終えたあと）", () => {
  it("動画の追加ではなく「もう1本練習する」を出し、押すと今日の目標BPMで始める", async () => {
    mockAttempts = [
      ...YESTERDAY_OK,
      { id: "a2", phraseId: "p1", date: new Date().toISOString(), bpm: 105, result: "ok" },
    ];
    client = createTestQueryClient();
    render(
      <QueryClientProvider client={client}>
        <ProgressScreen />
      </QueryClientProvider>,
    );

    fireEvent.press(await screen.findByRole("button", { name: /もう1本練習する/ }));

    expect(usePracticeStore.getState().activePhrasePractice?.goalBpm).toBe(105);
    expect(mockPush).toHaveBeenCalledWith("/(tabs)/practice");
  });
});

describe("卒業の知らせから開いた進捗タブ", () => {
  it("卒業一覧を選んだ状態で開き、頼みごとは1回で消す", async () => {
    act(() => usePracticeStore.getState().requestGraduatedList());
    client = createTestQueryClient();
    render(
      <QueryClientProvider client={client}>
        <ProgressScreen />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("卒業したフレーズはまだありません")).toBeTruthy();
    expect(usePracticeStore.getState().graduatedListRequested).toBe(false);
  });
});
