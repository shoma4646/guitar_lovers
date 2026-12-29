import { act, render, screen, waitFor } from "@testing-library/react-native";
import { practiceDateOf } from "@/shared/lib/practiceDay";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import { getPhraseAttempts, getPracticePhrases, getPracticeSessions } from "@/shared/services/storage";
import type { PhraseAttempt, PracticePhrase, PracticeSession } from "@/shared/types/models";
import { ProgressScreen } from "../ProgressScreen";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
jest.mock("@/shared/components/molecules/ScreenFrame", () => ({
  ScreenFrame: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@expo/vector-icons/MaterialIcons", () => () => null);
jest.mock("@expo/vector-icons/MaterialCommunityIcons", () => () => null);
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/shared/services/storage", () => ({
  getPracticeSessions: jest.fn(),
  getPhraseAttempts: jest.fn(),
  getPracticePhrases: jest.fn(),
  savePracticeSession: jest.fn(async () => undefined),
  deletePracticeSession: jest.fn(async () => undefined),
}));

type Deferred = { resolve: (value: unknown) => void; reject: (error: Error) => void };

const getters = [getPracticeSessions, getPhraseAttempts, getPracticePhrases] as jest.Mock[];
let deferreds: Map<jest.Mock, Deferred>;
let client: QueryClient | undefined;

function daysAgo(days: number, hour: number): Date {
  const now = practiceDateOf(new Date());
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, hour);
}

const phrase: PracticePhrase = {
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
const sessions: PracticeSession[] = [{ id: "s1", date: daysAgo(0, 4).toISOString(), duration: 600 }];
const attempts: PhraseAttempt[] = [
  { id: "a1", phraseId: "p1", date: daysAgo(1, 12).toISOString(), bpm: 100, result: "ok" },
];

beforeEach(() => {
  deferreds = new Map();
  for (const getter of getters) {
    getter.mockReset().mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          deferreds.set(getter, { resolve, reject });
        }),
    );
  }
});

afterEach(() => {
  client?.clear();
  client = undefined;
});

function renderScreen() {
  client = createTestQueryClient();
  render(
    <QueryClientProvider client={client}>
      <ProgressScreen />
    </QueryClientProvider>,
  );
}

async function settle(getter: jest.Mock, outcome: { data: unknown } | { error: Error }) {
  await act(async () => {
    const deferred = deferreds.get(getter);
    if ("error" in outcome) deferred?.reject(outcome.error);
    else deferred?.resolve(outcome.data);
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function expectNoEmptyState() {
  expect(screen.queryByText("フレーズを追加する")).toBeNull();
  expect(screen.queryByText(/フレーズを保存すると/)).toBeNull();
  expect(screen.queryByText("0")).toBeNull();
  expect(screen.queryByText("練習記録がありません")).toBeNull();
}

describe("ProgressScreen: 記録を読み込んでいる間", () => {
  it("3つの読み出しが終わるまで、0件の空状態や主ボタンではなく読み込み表示を出す", () => {
    renderScreen();

    expect(screen.getByTestId("progress-loading")).toBeTruthy();
    expectNoEmptyState();
    expect(screen.queryByRole("button", { name: /今日の1本を開く/ })).toBeNull();
    expect(screen.queryByLabelText(/^最近の記録/)).toBeNull();
    expect(screen.getByRole("header", { name: "進捗" })).toBeTruthy();
  });

  it("一部だけ読み終わっても、残りが読み込み中なら読み込み表示のまま", async () => {
    renderScreen();

    await settle(getPracticeSessions as jest.Mock, { data: sessions });
    await settle(getPhraseAttempts as jest.Mock, { data: attempts });

    expect(screen.getByTestId("progress-loading")).toBeTruthy();
    expectNoEmptyState();
  });

  it("読み込み中のあと失敗すると、読み込みエラーと再読み込みを出す", async () => {
    renderScreen();

    await settle(getPracticeSessions as jest.Mock, { data: sessions });
    await settle(getPhraseAttempts as jest.Mock, { data: attempts });
    await settle(getPracticePhrases as jest.Mock, { error: new Error("read failed") });

    await waitFor(() => expect(screen.queryByTestId("progress-loading")).toBeNull());
    expect(screen.getByText(/読み込めませんでした/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "再読み込み" })).toBeTruthy();
    expectNoEmptyState();
  });

  it("他が読み込み中でも、1つの失敗が確定した時点でエラーを出す", async () => {
    renderScreen();

    await settle(getPracticeSessions as jest.Mock, { error: new Error("read failed") });

    await waitFor(() => expect(screen.queryByTestId("progress-loading")).toBeNull());
    expect(screen.getByText(/読み込めませんでした/)).toBeTruthy();
  });

  it("読み込み中のあと成功すると、実データの数字と主ボタンを出す", async () => {
    renderScreen();

    await settle(getPracticeSessions as jest.Mock, { data: sessions });
    await settle(getPhraseAttempts as jest.Mock, { data: attempts });
    await settle(getPracticePhrases as jest.Mock, { data: [phrase] });

    await waitFor(() => expect(screen.queryByTestId("progress-loading")).toBeNull());
    expect(screen.getByLabelText(/^今週の練習日数 [1-7]日/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /今日の1本を開く/ })).toBeTruthy();
    expect(screen.getByLabelText("最近の記録 2件")).toBeTruthy();
  });
});
