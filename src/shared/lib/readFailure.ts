type ReadQuery = { isError: boolean; data: unknown };
type RefetchableQuery = { refetch: () => unknown };

/**
 * 読み出しの表示状態
 * - error: 読み出しに失敗し、表示できる値が無い
 * - pending: まだ値が届いていない（自動のやり直し中も含む）
 * - ready: 表示できる値がそろった
 */
export type ReadStatus = "error" | "pending" | "ready";

/**
 * 渡したクエリをまとめた表示状態を返す
 * 失敗が確定したものが1つでもあれば error、値が届いていないものがあれば pending。
 * 以前に読めた値が残っていれば、それを表示できるので失敗・読み込み中のどちらにもしない
 */
export function readStatus(...queries: ReadQuery[]): ReadStatus {
  if (queries.some((query) => query.isError && query.data === undefined)) return "error";
  if (queries.some((query) => query.data === undefined)) return "pending";
  return "ready";
}

/** 渡したクエリをすべて取り直す（再読み込みボタン用） */
export function refetchAll(...queries: RefetchableQuery[]): void {
  for (const query of queries) void query.refetch();
}
