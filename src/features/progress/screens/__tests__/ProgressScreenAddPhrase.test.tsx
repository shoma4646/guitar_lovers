import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { Alert } from "react-native";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import { PracticeScreen } from "@/features/practice/screens/PracticeScreen";
import { usePracticeStore, type PracticeSubTab } from "@/stores/practice";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import { ProgressScreen } from "../ProgressScreen";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";

jest.mock("@/features/practice/components/MetronomeEngine", () => ({ MetronomeEngine: () => null }));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
jest.mock("@/shared/components/molecules/ScreenFrame", () => ({
  ScreenFrame: ({ children }: { children: React.ReactNode }) => children,
}));
const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("expo-clipboard", () => ({
  isPasteButtonAvailable: false,
  getStringAsync: () => Promise.resolve(""),
  ClipboardPasteButton: () => null,
}));
jest.mock("@/features/practice/api/useRecentVideos", () => ({
  useRecentVideos: () => ({ data: [] }),
}));
jest.mock("@/features/practice/components/PracticeTab", () => ({
  PracticeTab: () => {
    const { Text: MockText } = jest.requireActual("react-native");
    return <MockText testID="mock-practice-tab">practice</MockText>;
  },
}));
jest.mock("@/features/practice/components/PresetsTab", () => ({
  PresetsTab: () => {
    const { Text: MockText } = jest.requireActual("react-native");
    return <MockText testID="mock-presets-tab">presets</MockText>;
  },
}));
jest.mock("@/features/practice/components/FavoritesTab", () => ({
  FavoritesTab: () => {
    const { Text: MockText } = jest.requireActual("react-native");
    return <MockText testID="mock-favorites-tab">favorites</MockText>;
  },
}));

const graduatedPhrase: PracticePhrase = {
  id: "p1",
  videoId: "dQw4w9WgXcQ",
  videoTitle: "video",
  name: "イントロ",
  startSec: 0,
  endSec: 10,
  initialBpm: 80,
  currentBpm: 160,
  targetBpm: 160,
  playbackRate: 1,
  graduatedAt: "2026-11-02T03:00:00.000Z",
  createdAt: "2026-11-01T03:00:00.000Z",
  updatedAt: "2026-11-02T03:00:00.000Z",
};

let mockPhrases: PracticePhrase[] = [];
const mockAttempts: PhraseAttempt[] = [];

jest.mock("@/shared/services/storage", () => ({
  getPracticeSessions: jest.fn(async () => []),
  getPhraseAttempts: jest.fn(async () => mockAttempts),
  getPracticePhrases: jest.fn(async () => mockPhrases),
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
  mockPhrases = [];
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

afterEach(() => {
  alertSpy.mockRestore();
  client?.clear();
  client = undefined;
});

/** タブは一度開くと裏でマウントされたままなので、練習タブと進捗タブを同時に描画して再現する */
async function renderTabs() {
  client = createTestQueryClient();
  render(
    <QueryClientProvider client={client}>
      <PracticeScreen />
      <ProgressScreen />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(client?.isFetching()).toBe(0));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function pressAddPhrase() {
  fireEvent.press(screen.getByRole("button", { name: /フレーズを追加する/ }));
}

function expectAddVideoSheetOpen() {
  expect(usePracticeStore.getState().addVideoSheetOpen).toBe(true);
  expect(screen.getByLabelText("YouTube URL入力")).toBeTruthy();
}

describe("進捗タブの「フレーズを追加する」の位置", () => {
  it.each([
    ["フレーズ0本なら、案内と同じ一覧の領域の中", () => [], true],
    ["全フレーズ卒業済みなら、一覧の領域の外（下端）", () => [graduatedPhrase], false],
  ])("%sに1つだけ出す", async (_name, phrases, isInsideList) => {
    mockPhrases = phrases();
    await renderTabs();

    const name = /フレーズを追加する/;
    expect(screen.getAllByRole("button", { name })).toHaveLength(1);
    const area = within(screen.getByTestId("phrase-list-area"));
    expect(area.queryAllByRole("button", { name })).toHaveLength(isInsideList ? 1 : 0);
    expect(area.queryAllByText("練習したいフレーズを登録しよう")).toHaveLength(isInsideList ? 1 : 0);
  });
});

describe("進捗タブの「フレーズを追加する」", () => {
  it.each([
    ["フレーズ0本", () => []],
    ["全フレーズ卒業済み", () => [graduatedPhrase]],
  ])("%sのとき、練習タブへ移り動画追加シートを開く", async (_name, phrases) => {
    mockPhrases = phrases();
    await renderTabs();
    expect(screen.queryByLabelText("YouTube URL入力")).toBeNull();

    pressAddPhrase();

    expect(mockPush).toHaveBeenCalledWith("/(tabs)/practice");
    expectAddVideoSheetOpen();
  });

  it.each<PracticeSubTab>(["presets", "favorites"])(
    "練習タブのサブタブが%sでも、サブタブを「今日」へ戻してシートを開く",
    async (subTab) => {
      usePracticeStore.getState().setPracticeSubTab(subTab);
      await renderTabs();

      pressAddPhrase();

      expect(usePracticeStore.getState().practiceSubTab).toBe("practice");
      expect(screen.getByTestId("mock-practice-tab")).toBeTruthy();
      expectAddVideoSheetOpen();
    },
  );

  it("動画を読み込み中でもシートを開き、そこから別の動画を読み込むときは切り替え確認を通る", async () => {
    mockPhrases = [graduatedPhrase];
    act(() => {
      const store = usePracticeStore.getState();
      store.startPhrasePractice(graduatedPhrase, todayGoalBpm(160));
      store.incrementCompletedReps();
    });
    await renderTabs();

    pressAddPhrase();
    expectAddVideoSheetOpen();

    fireEvent.changeText(screen.getByLabelText("YouTube URL入力"), "https://youtu.be/abcdefghijk");
    fireEvent.press(screen.getByRole("button", { name: "読み込む" }));

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(usePracticeStore.getState().loadedVideoId).toBe(graduatedPhrase.videoId);
  });

  it("シートを閉じるとストアの開閉状態も閉じる", async () => {
    await renderTabs();
    pressAddPhrase();

    act(() => {
      usePracticeStore.getState().setAddVideoSheetOpen(false);
    });

    expect(screen.queryByLabelText("YouTube URL入力")).toBeNull();
  });
});
