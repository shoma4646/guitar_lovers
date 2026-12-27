import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { resolveCurrentBpm } from "@/features/practice/lib/progression";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import {
  STORAGE_KEYS,
  getPhraseAttempts,
  getPracticePhrases,
  recordPhraseResult,
  savePracticePhrase,
  undoPhraseResult,
  updatePracticePhrase,
} from "../storage";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);

const PHRASE: PracticePhrase = {
  id: "p",
  videoId: "abc123def45",
  videoTitle: "テスト動画",
  name: "イントロ",
  startSec: 10,
  endSec: 20,
  initialBpm: 100,
  currentBpm: 100,
  targetBpm: 120,
  playbackRate: 1,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};
const WRONG: PhraseAttempt = {
  id: "wrong",
  phraseId: "p",
  date: "2026-09-03T00:00:00.000Z",
  bpm: 125,
  result: "ok",
};

const setItemMock = AsyncStorage.setItem as jest.MockedFunction<typeof AsyncStorage.setItem>;
const originalSetItemImpl = setItemMock.getMockImplementation()!;

beforeEach(async () => {
  await AsyncStorage.clear();
  await savePracticePhrase({ ...PHRASE, id: "other" });
  await savePracticePhrase(PHRASE);
  await recordPhraseResult({ ...WRONG, id: "other-ok", phraseId: "other", bpm: 118 });
});

afterEach(() => {
  setItemMock.mockImplementation(originalSetItemImpl);
});

describe("undoPhraseResult", () => {
  it("記録してから取り消すと、保存されたフレーズと記録が記録前と同じになる", async () => {
    const phrases = await getPracticePhrases();
    const attempts = await getPhraseAttempts();

    await recordPhraseResult(WRONG);
    await undoPhraseResult(WRONG);

    expect(await getPracticePhrases()).toEqual(phrases);
    expect(await getPhraseAttempts()).toEqual(attempts);
  });

  it.each([STORAGE_KEYS.PRACTICE_PHRASES, STORAGE_KEYS.PHRASE_ATTEMPTS])(
    "%s の書き込みに失敗したら取り消し前の到達BPMに見え、再実行で完了する",
    async (failingKey) => {
      await recordPhraseResult(WRONG);
      setItemMock.mockImplementation((key, value) =>
        key === failingKey ? Promise.reject(new Error("disk full")) : originalSetItemImpl(key, value),
      );

      await expect(undoPhraseResult(WRONG)).rejects.toThrow("disk full");

      const phrase = (await getPracticePhrases()).find((p) => p.id === "p")!;
      const attempts = (await getPhraseAttempts()).filter((a) => a.phraseId === "p");
      expect(resolveCurrentBpm(phrase.currentBpm, attempts)).toBe(125);

      setItemMock.mockImplementation(originalSetItemImpl);
      await undoPhraseResult(WRONG);
      expect((await getPracticePhrases()).find((p) => p.id === "p")).toEqual(PHRASE);
      expect((await getPhraseAttempts()).map((a) => a.id)).toEqual(["other-ok"]);
    },
  );

  it.each([
    { label: "弾けなかった", wrong: { ...WRONG, result: "ng" as const } },
    { label: "あやしい", wrong: { ...WRONG, result: "partial" as const } },
    { label: "到達BPMより遅い弾けた", wrong: { ...WRONG, bpm: 110 } },
    { label: "到達BPMと同じ弾けた", wrong: { ...WRONG, bpm: 120 } },
  ])("過去の記録が壊れて欠けていても、「$label」の取り消しでは到達BPMと卒業を変えない", async ({ wrong }) => {
    const reached = { ...PHRASE, id: "reached", currentBpm: 120 };
    await savePracticePhrase(reached);
    await AsyncStorage.removeItem(STORAGE_KEYS.PHRASE_ATTEMPTS);
    const attempt = { ...wrong, phraseId: "reached" };
    await recordPhraseResult(attempt);

    await undoPhraseResult(attempt);

    expect((await getPracticePhrases()).find((p) => p.id === "reached")).toEqual(reached);
    expect(await getPhraseAttempts()).toEqual([]);
  });

  it("記録した後に名前と目標BPMを編集していても、編集を残して到達BPMを戻す", async () => {
    await recordPhraseResult(WRONG);
    await updatePracticePhrase("p", { name: "サビ", targetBpm: 140 });

    await undoPhraseResult(WRONG);

    expect((await getPracticePhrases()).find((p) => p.id === "p")).toEqual({
      ...PHRASE,
      name: "サビ",
      targetBpm: 140,
    });
  });

  it("フレーズが削除済みなら、ほかのフレーズと記録を変えない", async () => {
    await undoPhraseResult({ id: "wrong", phraseId: "missing" });

    expect((await getPracticePhrases()).map((p) => p.id)).toEqual(["p", "other"]);
    expect((await getPhraseAttempts()).map((a) => a.id)).toEqual(["other-ok"]);
  });
});
