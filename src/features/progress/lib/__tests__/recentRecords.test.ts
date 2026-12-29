import type { PhraseAttempt, PracticePhrase, PracticeSession } from "@/shared/types/models";
import { attemptResultText, spokenAttemptResult } from "../attemptText";
import { mergeRecentRecords } from "../recentRecords";

const at = (day: number) => new Date(2026, 9, day, 12).toISOString();
const phrase = { id: "p1", name: "イントロ" } as PracticePhrase;
const session = (id: string, day: number): PracticeSession => ({ id, date: at(day), duration: 60 });
const attempt = (id: string, day: number, overrides: Partial<PhraseAttempt> = {}): PhraseAttempt => ({
  id,
  phraseId: "p1",
  date: at(day),
  bpm: 115,
  result: "ok",
  ...overrides,
});

describe("mergeRecentRecords", () => {
  it("セッションと練習結果を日時の新しい順に並べ、同じidでも別の行として扱う", () => {
    const records = mergeRecentRecords([session("x", 3), session("s", 1)], [attempt("x", 2), attempt("a", 4)], [phrase]);
    expect(records.map((record) => record.key)).toEqual(["attempt:a", "session:x", "attempt:x", "session:s"]);
  });

  it("練習結果にはフレーズ名を付け、フレーズを削除していればそのことが分かる名前にする", () => {
    const records = mergeRecentRecords([], [attempt("a", 2), attempt("b", 1, { phraseId: "gone" })], [phrase]);
    expect(records.map((record) => record.kind === "attempt" && record.phraseName)).toEqual([
      "イントロ",
      "削除したフレーズ",
    ]);
  });
});

describe("練習結果1件の表記", () => {
  it("回数があれば出し、無ければ省く", () => {
    expect(attemptResultText(attempt("a", 1, { reps: 3 }))).toBe("115 BPM 弾けた ×3回");
    expect(attemptResultText(attempt("a", 1, { result: "ng" }))).toBe("115 BPM 弾けなかった");
  });

  it("読み上げでは、残っている項目だけを1文にまとめる", () => {
    expect(spokenAttemptResult(attempt("a", 1))).toBe("115 BPM、弾けた");
    expect(spokenAttemptResult(attempt("a", 1, { reps: 3, playbackRate: 0.75, durationSec: 905 }))).toBe(
      "115 BPM、弾けた、3回、0.75倍速、練習15分",
    );
  });
});
