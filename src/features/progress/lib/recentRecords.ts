import type { PhraseAttempt, PracticePhrase, PracticeSession } from "@/shared/types/models";

/** 「最近の記録」の1行。練習セッション（タイマー・手動）か、フレーズの練習結果 */
export type RecentRecord =
  | { kind: "session"; key: string; date: string; session: PracticeSession }
  | { kind: "attempt"; key: string; date: string; attempt: PhraseAttempt; phraseName: string };

const DELETED_PHRASE_NAME = "削除したフレーズ";

/**
 * 練習セッションと練習結果を、日時の新しい順に1つの一覧へまとめる
 * @param phrases - 全フレーズ（練習結果にフレーズ名を付けるために使う）
 */
export function mergeRecentRecords(
  sessions: PracticeSession[],
  attempts: PhraseAttempt[],
  phrases: PracticePhrase[],
): RecentRecord[] {
  const names = new Map(phrases.map((phrase) => [phrase.id, phrase.name]));
  const records: RecentRecord[] = [
    ...sessions.map((session) => ({
      kind: "session" as const,
      key: `session:${session.id}`,
      date: session.date,
      session,
    })),
    ...attempts.map((attempt) => ({
      kind: "attempt" as const,
      key: `attempt:${attempt.id}`,
      date: attempt.date,
      attempt,
      phraseName: names.get(attempt.phraseId) ?? DELETED_PHRASE_NAME,
    })),
  ];
  return records.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}
