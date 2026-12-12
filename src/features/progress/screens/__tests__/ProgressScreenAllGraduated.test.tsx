import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { getPracticePhrases } from "@/shared/services/storage";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import type { PracticePhrase } from "@/shared/types/models";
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
  getPracticeSessions: jest.fn(async () => []),
  getPhraseAttempts: jest.fn(async () => []),
  getPracticePhrases: jest.fn(async () => []),
  savePracticeSession: jest.fn(async () => undefined),
  deletePracticeSession: jest.fn(async () => undefined),
  StorageValidationError: class StorageValidationError extends Error {},
}));

function phrase(index: number, graduated: boolean): PracticePhrase {
  const at = new Date(2026, 10, 1 + index, 12).toISOString();
  return {
    id: `p${index}`,
    videoId: "dQw4w9WgXcQ",
    videoTitle: "video",
    name: `フレーズ${index}`,
    startSec: 0,
    endSec: 10,
    currentBpm: graduated ? 160 : 100,
    targetBpm: 160,
    playbackRate: 1,
    createdAt: at,
    updatedAt: at,
    initialBpm: 80,
    graduatedAt: graduated ? at : undefined,
  };
}

const FIRST_TIME_GUIDE = /^練習タブでフレーズを保存すると/;
const ALL_GRADUATED = "上達中のフレーズはありません。すべて卒業しました";

let client: QueryClient | undefined;

afterEach(() => {
  client?.clear();
  client = undefined;
});

async function renderWithPhrases(phrases: PracticePhrase[]) {
  jest.mocked(getPracticePhrases).mockResolvedValue(phrases);
  client = createTestQueryClient();
  render(
    <QueryClientProvider client={client}>
      <ProgressScreen />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(client?.isFetching()).toBe(0));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("ProgressScreen: フレーズをすべて卒業したとき", () => {
  const allGraduated = [phrase(1, true), phrase(2, true)];

  it("「卒業」を選んだ状態で開き、初回向けの案内は出さずに卒業一覧を出す", async () => {
    await renderWithPhrases(allGraduated);

    expect(screen.getByRole("tab", { name: /卒業/ })).toBeSelected();
    expect(screen.getByRole("tab", { name: /上達中/ })).not.toBeSelected();
    expect(screen.getAllByTestId("graduated-phrase-row")).toHaveLength(2);
    expect(screen.queryByText(FIRST_TIME_GUIDE)).toBeNull();
  });

  it("「上達中」に切り替えると、すべて卒業したことを伝える", async () => {
    await renderWithPhrases(allGraduated);

    fireEvent.press(screen.getByRole("tab", { name: /上達中/ }));

    expect(screen.getByRole("tab", { name: /上達中/ })).toBeSelected();
    expect(screen.getByText(ALL_GRADUATED)).toBeTruthy();
    expect(screen.queryByText(FIRST_TIME_GUIDE)).toBeNull();
  });
});

describe("ProgressScreen: 初期のセグメントと空の案内（卒業がすべてではないとき）", () => {
  it("フレーズが1本もなければ「上達中」で開き、初回向けの案内を出す", async () => {
    await renderWithPhrases([]);

    expect(screen.getByRole("tab", { name: /上達中/ })).toBeSelected();
    expect(screen.getByText(FIRST_TIME_GUIDE)).toBeTruthy();
  });

  it("上達中が1本でもあれば「上達中」で開く", async () => {
    await renderWithPhrases([phrase(1, true), phrase(2, false)]);

    expect(screen.getByRole("tab", { name: /上達中/ })).toBeSelected();
    expect(screen.getAllByTestId("phrase-progress-row")).toHaveLength(1);
  });
});
