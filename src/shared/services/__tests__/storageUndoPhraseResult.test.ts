import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { resolveCurrentBpm } from "@/features/practice/lib/progression";
import type { PhraseAttempt, PracticePhrase } from "@/shared/types/models";
import {
  getPhraseAttempts,
  getPracticePhrases,
  phraseAttemptsKey,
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

async function reachedBpm(id: string): Promise<number> {
  const phrase = (await getPracticePhrases()).find((p) => p.id === id)!;
  return resolveCurrentBpm(phrase, (await getPhraseAttempts()).filter((a) => a.phraseId === id));
}

describe("undoPhraseResult", () => {
  it("記録してから取り消すと、保存されたフレーズと記録が記録前と同じになる", async () => {
    const phrases = await getPracticePhrases();
    const attempts = await getPhraseAttempts();

    await recordPhraseResult(WRONG);
    await undoPhraseResult(WRONG);

    expect(await getPracticePhrases()).toEqual(phrases);
    expect(await getPhraseAttempts()).toEqual(attempts);
  });

  it("書き込みは1回だけで、失敗したら取り消し前のまま残り、再実行で完了する", async () => {
    await recordPhraseResult(WRONG);
    setItemMock.mockImplementation(() => Promise.reject(new Error("disk full")));

    await expect(undoPhraseResult(WRONG)).rejects.toThrow("disk full");
    expect(await reachedBpm("p")).toBe(125);

    setItemMock.mockImplementation(originalSetItemImpl);
    setItemMock.mockClear();
    await undoPhraseResult(WRONG);
    expect(setItemMock.mock.calls.map(([key]) => key)).toEqual([phraseAttemptsKey(WRONG.date)]);
    expect((await getPhraseAttempts()).map((a) => a.id)).toEqual(["other-ok"]);
  });

  it("到達BPMを上げた記録を取り消すと、残りの弾けた記録の最大BPMまで下がる", async () => {
    await recordPhraseResult({ ...WRONG, id: "earlier", bpm: 110 });
    await recordPhraseResult(WRONG);
    expect(await reachedBpm("p")).toBe(125);

    await undoPhraseResult(WRONG);
    expect(await reachedBpm("p")).toBe(110);

    await undoPhraseResult({ id: "earlier" });
    expect(await reachedBpm("p")).toBe(100);
  });

  it("記録した後に名前と目標BPMを編集していても、編集は残る", async () => {
    await recordPhraseResult(WRONG);
    await updatePracticePhrase("p", { name: "サビ", targetBpm: 140 });

    await undoPhraseResult(WRONG);

    expect((await getPracticePhrases()).find((p) => p.id === "p")).toEqual({
      ...PHRASE,
      name: "サビ",
      targetBpm: 140,
    });
  });

  it("記録が保存されていなければ、フレーズと記録を変えない", async () => {
    await undoPhraseResult({ id: "wrong" });

    expect((await getPracticePhrases()).map((p) => p.id)).toEqual(["p", "other"]);
    expect((await getPhraseAttempts()).map((a) => a.id)).toEqual(["other-ok"]);
  });
});
