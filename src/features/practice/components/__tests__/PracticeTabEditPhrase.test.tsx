import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { Modal } from "react-native";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";
import { savePracticePhrase } from "@/shared/services/storage";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import type { PracticePhrase } from "@/shared/types/models";
import { usePracticeStore } from "@/stores/practice";
import { PracticeTab } from "../PracticeTab";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: () => {} }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("@/features/reminder/hooks/useReminderPermissionPrompt", () => ({
  useReminderPermissionPrompt: () => jest.fn(),
}));
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => ({ useKeepAwakeWhileFocused: () => {} }));
jest.mock("../VideoPlayerCard", () => ({ VideoPlayerCard: () => null }));
jest.mock("../PracticeSeekBar", () => ({ PracticeSeekBar: () => null }));

function makePhrase(id: string, name: string, currentBpm: number): PracticePhrase {
  return {
    id,
    videoId: "abc123def45",
    videoTitle: "動画",
    name,
    startSec: 10,
    endSec: 20,
    currentBpm,
    initialBpm: 80,
    targetBpm: 120,
    playbackRate: 1,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
  };
}

const initialState = usePracticeStore.getState();
let client: QueryClient;

beforeEach(async () => {
  await AsyncStorage.clear();
  await savePracticePhrase(makePhrase("p1", "イントロ", 80));
  await savePracticePhrase(makePhrase("p2", "卒業フレーズ", 120));
  usePracticeStore.setState(initialState, true);
  client = createTestQueryClient();
});

afterEach(() => client.clear());

function renderTab() {
  render(
    <QueryClientProvider client={client}>
      <PracticeTab onOpenAddVideo={jest.fn()} />
    </QueryClientProvider>,
  );
}

const chooseEdit = (row: ReturnType<typeof screen.getByRole>) =>
  fireEvent(row, "accessibilityAction", { nativeEvent: { actionName: "edit" } });

/** iOSのModalが閉じ終わったときの通知を、開いていない全シートへ送る */
function finishDismiss() {
  act(() => {
    for (const modal of screen.UNSAFE_getAllByType(Modal)) {
      if (!modal.props.visible) modal.props.onDismiss?.();
    }
  });
}

it("今日の1本の編集で名前を直すと、カードの表示が変わる", async () => {
  renderTab();
  chooseEdit(await screen.findByRole("button", { name: "この1本から始める" }));
  fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "イントロ前半");
  fireEvent.press(screen.getByText("保存する"));

  await waitFor(() => expect(screen.getByTestId("today-pick-phrase-name")).toHaveTextContent("イントロ前半"));
  expect(screen.queryByLabelText("フレーズ名入力")).toBeNull();
});

it.each([
  ["すべてのフレーズ", () => fireEvent.press(screen.getByRole("button", { name: /^すべてのフレーズ/ }))],
  ["メニューと道具", () => act(() => usePracticeStore.getState().setToolsSheetOpen(true))],
])("「%s」のシートからは、シートが閉じ終わってから編集シートを開く", async (_title, openSheet) => {
  renderTab();
  await screen.findByRole("button", { name: "この1本から始める" });
  openSheet();
  chooseEdit(screen.getByRole("button", { name: /^卒業済み、卒業フレーズ/ }));

  expect(screen.queryByLabelText("目標BPM入力")).toBeNull();
  finishDismiss();
  expect(screen.getByLabelText("目標BPM入力").props.value).toBe("120");
});

it("編集の途中で通知から練習が始まっても、入力は残る", async () => {
  renderTab();
  chooseEdit(await screen.findByRole("button", { name: "この1本から始める" }));
  fireEvent.changeText(screen.getByLabelText("フレーズ名入力"), "イントロ前半");
  act(() => usePracticeStore.getState().startPhrasePractice(makePhrase("p1", "イントロ", 80), todayGoalBpm(80)));

  expect(screen.getByRole("button", { name: "メニューを開く" })).toBeTruthy();
  expect(screen.getByLabelText("フレーズ名入力").props.value).toBe("イントロ前半");
});
