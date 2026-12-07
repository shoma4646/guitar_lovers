import { z } from "zod";
import type { FavoriteVideo, RecentVideo } from "../models";
import type { useToggleFavoriteVideo } from "@/features/practice/api/useToggleFavoriteVideo";
import type { useAddRecentVideo } from "@/features/practice/api/useAddRecentVideo";
import { favoriteVideoSchema } from "@/shared/lib/schemas/favoriteVideo";
import { recentVideoSchema } from "@/shared/lib/schemas/recentVideo";

/** AとBが同じ型ならtrue（片方向の代入可能性ではなく、完全一致を見る） */
type Equals<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type FavoriteToggleArgs = Parameters<ReturnType<typeof useToggleFavoriteVideo>["mutate"]>[0];
type AddedFavorite = Extract<FavoriteToggleArgs, { type: "add" }>["video"];
type RecordedRecent = Parameters<ReturnType<typeof useAddRecentVideo>["mutate"]>[0];

const favoriteMatchesSchema: Equals<FavoriteVideo, z.infer<typeof favoriteVideoSchema>> = true;
const recentMatchesSchema: Equals<RecentVideo, z.infer<typeof recentVideoSchema>> = true;
const addedFavoriteMatchesSchema: Equals<AddedFavorite, z.infer<typeof favoriteVideoSchema>> = true;
const recordedRecentMatchesSchema: Equals<RecordedRecent, z.infer<typeof recentVideoSchema>> = true;

/** スキーマに必須項目を足したときの型（例: チャンネル名） */
const favoriteWithChannelSchema = favoriteVideoSchema.extend({ channelName: z.string() });
const recentWithChannelSchema = recentVideoSchema.extend({ channelName: z.string() });

/** 作成箇所が今渡している項目だけの値 */
const createdFavorite: AddedFavorite = {
  id: "f",
  videoId: "abc123def45",
  title: "t",
  addedAt: "2026-10-01T09:00:00.000Z",
};
const recordedRecent: RecordedRecent = {
  videoId: "abc123def45",
  title: "t",
  lastWatchedAt: "2026-10-01T09:00:00.000Z",
};

// @ts-expect-error スキーマに必須項目を足すと、今の作成箇所の値はお気に入りの型に合わなくなる
const favoriteAfterSchemaChange: z.infer<typeof favoriteWithChannelSchema> = createdFavorite;
// @ts-expect-error スキーマに必須項目を足すと、今の記録箇所の値は最近見た動画の型に合わなくなる
const recentAfterSchemaChange: z.infer<typeof recentWithChannelSchema> = recordedRecent;

describe("お気に入り・最近見た動画の型は保存スキーマから作る", () => {
  it("型・作成箇所・記録箇所の型が保存スキーマと一致する（型検査で確かめる）", () => {
    expect([
      favoriteMatchesSchema,
      recentMatchesSchema,
      addedFavoriteMatchesSchema,
      recordedRecentMatchesSchema,
    ]).toEqual([true, true, true, true]);
    expect([favoriteAfterSchemaChange, recentAfterSchemaChange]).toHaveLength(2);
  });

  it("必須項目を足したスキーマでは、今の作成箇所・記録箇所の値は書き込み時の検査も通らない", () => {
    expect(favoriteWithChannelSchema.safeParse(createdFavorite).success).toBe(false);
    expect(recentWithChannelSchema.safeParse(recordedRecent).success).toBe(false);
  });
});
