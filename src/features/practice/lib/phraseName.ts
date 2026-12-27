import type { PracticePhrase } from "@/shared/types/models";

type NamedPhrase = Pick<PracticePhrase, "name" | "archivedAt">;

/** 同じ名前のフレーズがあるときの注意。保存は止めない */
export const DUPLICATE_PHRASE_NAME_MESSAGE = "同じ名前のフレーズがあります（区別しやすい名前がおすすめです）";

/** 入力した名前（前後の空白は無視）と同じ名前の、アーカイブされていない保存済みフレーズを返す。空の名前や該当なしはundefined */
export function findDuplicatePhraseName<T extends NamedPhrase>(name: string, phrases: readonly T[]): T | undefined {
  const trimmed = name.trim();
  if (trimmed === "") return undefined;
  return phrases.find((phrase) => phrase.archivedAt === undefined && phrase.name.trim() === trimmed);
}
