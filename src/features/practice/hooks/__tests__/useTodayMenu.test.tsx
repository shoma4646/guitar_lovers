import { renderHook, waitFor } from "@testing-library/react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import { getPhraseAttempts, getPracticePhrases } from "@/shared/services/storage";
import { phraseAttemptsQueryKey } from "@/features/practice/api/usePhraseAttempts";
import { practicePhrasesQueryKey } from "@/features/practice/api/usePracticePhrases";
import type { PracticePhrase } from "@/shared/types/models";
import { clearSharedTodayMenu, useTodayMenu } from "../useTodayMenu";

jest.mock("@/shared/services/storage", () => ({
  getPhraseAttempts: jest.fn(),
  getPracticePhrases: jest.fn(),
}));

const PHRASE: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "テスト動画",
  name: "フレーズ1",
  startSec: 10,
  endSec: 20,
  currentBpm: 100,
  targetBpm: 150,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

let client: QueryClient;

function renderTodayMenu() {
  client = createTestQueryClient();
  return renderHook(() => useTodayMenu(), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}

beforeEach(() => {
  clearSharedTodayMenu();
  (getPracticePhrases as jest.Mock).mockReset().mockResolvedValue([PHRASE]);
  (getPhraseAttempts as jest.Mock).mockReset().mockResolvedValue([]);
});

afterEach(() => {
  client.clear();
});

describe("useTodayMenu", () => {
  it("練習記録の読み出しに失敗したら、記録0件として組み立てず空を返す", async () => {
    (getPhraseAttempts as jest.Mock).mockRejectedValue(new Error("Couldn't read row 0, col 0 from CursorWindow"));

    const { result } = renderTodayMenu();

    await waitFor(() => {
      expect(client.getQueryState(phraseAttemptsQueryKey)?.status).toBe("error");
      expect(client.getQueryState(practicePhrasesQueryKey)?.status).toBe("success");
    });
    expect(result.current).toEqual([]);
  });

  it("練習記録の読み込み中も空を返し、読めたらメニューを組み立てる", async () => {
    let resolveAttempts: (value: never[]) => void = () => {};
    (getPhraseAttempts as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        resolveAttempts = resolve;
      }),
    );

    const { result } = renderTodayMenu();
    expect(result.current).toEqual([]);

    resolveAttempts([]);
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current[0].phrase.id).toBe("p1");
  });
});
