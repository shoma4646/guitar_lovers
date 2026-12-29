import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { Alert } from "react-native";
import { phraseAttemptsQueryKey } from "@/features/practice/api/usePhraseAttempts";
import { practicePhrasesQueryKey } from "@/features/practice/api/usePracticePhrases";
import { todayGoalBpm } from "@/features/practice/testing/todayGoalBpm";
import { getPracticePhrases, savePracticePhrase, STORAGE_KEYS } from "@/shared/services/storage";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import type { PracticePhrase } from "@/shared/types/models";
import { usePracticeStore } from "@/stores/practice";
import { PhraseEditSheet } from "../PhraseEditSheet";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const phrase: PracticePhrase = {
  id: "p1",
  videoId: "abc123def45",
  videoTitle: "動画",
  name: "イントロ",
  startSec: 32,
  endSec: 45,
  initialBpm: 120,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};
const other: PracticePhrase = { ...phrase, id: "p2", name: "サビ" };
const initialState = usePracticeStore.getState();

let client: QueryClient;
let alertSpy: jest.SpyInstance;

beforeEach(async () => {
  await AsyncStorage.clear();
  await savePracticePhrase(other);
  await savePracticePhrase(phrase);
  usePracticeStore.setState(initialState, true);
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  client = createTestQueryClient();
  client.setQueryData(practicePhrasesQueryKey, [phrase, other]);
  client.setQueryData(phraseAttemptsQueryKey, []);
});

afterEach(() => {
  alertSpy.mockRestore();
  client.clear();
});

function open(raisesTarget = false) {
  const onClose = jest.fn();
  render(
    <QueryClientProvider client={client}>
      <PhraseEditSheet request={{ phrase, raisesTarget }} onClose={onClose} />
    </QueryClientProvider>,
  );
  return onClose;
}

const nameInput = () => screen.getByLabelText("フレーズ名入力");
const targetInput = () => screen.getByLabelText("目標BPM入力");
const pressSave = () => fireEvent.press(screen.getByText("保存する"));
const saved = async () => (await getPracticePhrases()).find((p) => p.id === "p1");

function practice(active: PracticePhrase) {
  usePracticeStore.setState({
    metronomeBpm: 112,
    pendingAttemptId: "attempt-1",
    activePhrasePractice: {
      phrase: active,
      goalBpm: todayGoalBpm(100),
      targetReps: 3,
      completedReps: 2,
      startedAt: 1,
    },
  });
}

it("名前だけ直すと、名前だけが変わり、並び順の日時は残る", async () => {
  const onClose = open();
  fireEvent.changeText(nameInput(), "イントロ前半");
  pressSave();

  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(await saved()).toEqual({ ...phrase, name: "イントロ前半" });
});

it("「目標を上げる」では目標+10が入っていて、そのまま保存できる", async () => {
  const onClose = open(true);
  expect(targetInput().props.value).toBe("130");
  pressSave();

  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect((await saved())?.targetBpm).toBe(130);
});

it("到達BPM以下の目標はエラーを出して保存しない", async () => {
  const onClose = open();
  fireEvent.changeText(targetInput(), "110");
  pressSave();

  expect(screen.getByTestId("edit-phrase-error-targetBpm")).toHaveTextContent(
    "目標BPMは到達BPM（120）より大きい値にしてください",
  );
  expect(onClose).not.toHaveBeenCalled();
  expect(await saved()).toEqual(phrase);
});

it("何も変えずに保存すると、書き込まずに閉じる", () => {
  jest.mocked(AsyncStorage.setItem).mockClear();
  const onClose = open();
  pressSave();

  expect(onClose).toHaveBeenCalledTimes(1);
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
});

it("自分の名前には同名の注意を出さず、別のフレーズと同じ名前にすると出す", () => {
  open();
  expect(screen.queryByTestId("edit-phrase-duplicate-name")).toBeNull();

  fireEvent.changeText(nameInput(), "サビ");
  expect(screen.getByTestId("edit-phrase-duplicate-name")).toBeTruthy();
});

it("保存に失敗したら閉じず、入力を残してもう一度保存できる", async () => {
  const onClose = open();
  fireEvent.changeText(nameInput(), "イントロ前半");
  const setItem = jest.mocked(AsyncStorage.setItem);
  setItem.mockImplementationOnce(async (key) => {
    expect(key).toBe(STORAGE_KEYS.PRACTICE_PHRASES);
    throw new Error("書き込み失敗");
  });
  pressSave();
  await waitFor(() => expect(alertSpy).toHaveBeenCalledTimes(1));
  expect(onClose).not.toHaveBeenCalled();
  expect(nameInput().props.value).toBe("イントロ前半");

  await waitFor(() => expect(screen.getByRole("button", { name: "保存する" })).toBeEnabled());
  pressSave();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});

it("保存を連打しても書き込みは1回だけ", async () => {
  const onClose = open(true);
  jest.mocked(AsyncStorage.setItem).mockClear();
  pressSave();
  pressSave();

  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
});

it("入力の途中で閉じようとすると、破棄の確認を出す", () => {
  const onClose = open(true);
  fireEvent.changeText(targetInput(), "150");
  fireEvent.press(screen.getByRole("button", { name: "閉じる" }));

  expect(alertSpy.mock.calls[0][0]).toBe("入力した内容を破棄しますか？");
  expect(onClose).not.toHaveBeenCalled();
});

it("練習中のフレーズなら、名前・目標・今日の目標に反映し、回数とメトロノームは保つ", async () => {
  practice(phrase);
  const onClose = open(true);
  fireEvent.changeText(nameInput(), "イントロ前半");
  pressSave();
  await waitFor(() => expect(onClose).toHaveBeenCalled());

  const state = usePracticeStore.getState();
  expect(state.activePhrasePractice).toMatchObject({
    phrase: { id: "p1", name: "イントロ前半", targetBpm: 130 },
    completedReps: 2,
    startedAt: 1,
  });
  expect(state.metronomeBpm).toBe(112);
  expect(state.pendingAttemptId).toBe("attempt-1");
});

it("練習中の別のフレーズには影響しない", async () => {
  practice(other);
  const before = usePracticeStore.getState().activePhrasePractice;
  const onClose = open(true);
  pressSave();
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  await act(async () => {});

  expect(usePracticeStore.getState().activePhrasePractice).toBe(before);
});

it("卒業済みを「編集」で開くと目標は今のままで、「目標を130に上げる」を押したときだけ上がる", async () => {
  const onClose = open();
  expect(targetInput().props.value).toBe("120");
  fireEvent.press(screen.getByRole("button", { name: "目標を130に上げる" }));
  expect(targetInput().props.value).toBe("130");
  expect(screen.queryByRole("button", { name: "目標を130に上げる" })).toBeNull();
  pressSave();

  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect((await saved())?.targetBpm).toBe(130);
});

it("練習の記録を読み込めていない間は保存できない", async () => {
  client.setQueryDefaults(phraseAttemptsQueryKey, { enabled: false });
  client.removeQueries({ queryKey: phraseAttemptsQueryKey });
  const onClose = open();
  fireEvent.changeText(nameInput(), "イントロ前半");
  fireEvent(nameInput(), "submitEditing");

  expect(screen.getByRole("button", { name: "保存する" })).toBeDisabled();
  expect(screen.getByTestId("edit-phrase-bpm-hint")).toHaveTextContent(
    "練習の記録を読み込めていないため、まだ保存できません",
  );
  await act(async () => {});
  expect(onClose).not.toHaveBeenCalled();
  expect(await saved()).toEqual(phrase);
});

it("拍子だけ直すと拍子だけが保存され、練習中のメトロノームにも反映する", async () => {
  practice(phrase);
  const onClose = open();
  expect(screen.getByRole("radio", { name: "4拍" }).props.accessibilityState).toEqual({ checked: true });
  fireEvent.press(screen.getByRole("radio", { name: "3拍" }));
  pressSave();

  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(await saved()).toEqual({ ...phrase, beatsPerBar: 3 });
  expect(usePracticeStore.getState().metronomeBeatsPerBar).toBe(3);
  expect(usePracticeStore.getState().activePhrasePractice?.phrase.beatsPerBar).toBe(3);
});
