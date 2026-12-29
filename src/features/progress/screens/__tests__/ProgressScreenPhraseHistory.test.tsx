import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Modal } from "react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { getPhraseAttempts, getPracticePhrases } from "@/shared/services/storage";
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
  StorageValidationError: class StorageValidationError extends Error {},
}));

function phrase(index: number, initialBpm = 80): PracticePhrase {
  const at = new Date(2026, 10, 1 + index, 12).toISOString();
  return {
    id: `p${index}`,
    videoId: "dQw4w9WgXcQ",
    videoTitle: "video",
    name: `フレーズ${index}`,
    startSec: 0,
    endSec: 10,
    targetBpm: 160,
    playbackRate: 1,
    createdAt: at,
    updatedAt: at,
    initialBpm,
  };
}

let client: QueryClient | undefined;

afterEach(() => {
  client?.clear();
  client = undefined;
});

async function renderWithPhrases(phrases: PracticePhrase[]) {
  jest.mocked(getPracticePhrases).mockResolvedValue(phrases);
  jest.mocked(getPhraseAttempts).mockResolvedValue([
    { id: "a0", phraseId: "p0", date: new Date(2026, 10, 20, 12).toISOString(), bpm: 90, result: "ok", reps: 3 },
  ]);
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

describe("ProgressScreen: フレーズの記録", () => {
  it("上達中の行を押すと、そのフレーズの記録を開き、閉じられる", async () => {
    await renderWithPhrases([phrase(0), phrase(1)]);
    const row = screen.getByRole("button", { name: /^フレーズ0、/ });
    expect(row.props.accessibilityHint).toBe("記録を見る");
    fireEvent.press(row);

    expect(screen.getByText("フレーズ0の記録")).toBeTruthy();
    expect(screen.getByText("90 BPM 弾けた ×3回")).toBeTruthy();

    fireEvent.press(screen.getByLabelText("閉じる"));
    expect(screen.queryByText("フレーズ0の記録")).toBeNull();
  });

  it("卒業の行を押しても開く", async () => {
    await renderWithPhrases([phrase(0, 160)]);
    fireEvent.press(screen.getByRole("button", { name: /^フレーズ0、.*卒業/ }));
    expect(screen.getByText("フレーズ0の記録")).toBeTruthy();
  });

  it("全件シートの行からは、全件シートを閉じ終わってから開く", async () => {
    await renderWithPhrases([0, 1, 2, 3, 4, 5].map((i) => phrase(i)));
    fireEvent.press(screen.getByText(/^他\d+本を見る$/));
    fireEvent.press(screen.getAllByRole("button", { name: /^フレーズ1、/ }).at(-1)!);
    expect(screen.queryByText("フレーズ1の記録")).toBeNull();

    const allPhrases = screen.UNSAFE_getAllByType(Modal);
    act(() => allPhrases.forEach((modal) => modal.props.onDismiss?.()));
    expect(screen.getByText("フレーズ1の記録")).toBeTruthy();
  });
});
