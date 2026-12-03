import type { Bookmark } from "@/shared/types/models";

const NUMBERED_LABEL = /^ブックマーク (\d+)$/;

/** 新しいブックマークの名前。「ブックマーク N」形式の名前の最大番号＋1にし、削除後に足しても名前が重ならないようにする */
export function nextBookmarkLabel(bookmarks: readonly Pick<Bookmark, "label">[]): string {
  const maxNumber = bookmarks.reduce((max, bm) => {
    const match = bm.label?.match(NUMBERED_LABEL);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `ブックマーク ${maxNumber + 1}`;
}
