import { z } from "zod";

/** 応答を待つ上限 */
const TIMEOUT_MS = 8000;

const oEmbedSchema = z.object({ title: z.string().trim().min(1) });

/**
 * YouTube上の動画の名前を、公開の埋め込み情報（oEmbed）から取得する
 * 通信の失敗・時間切れ・非公開などで名前が分からないときは例外を投げる
 */
export async function fetchVideoTitle(videoId: string): Promise<string> {
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl)}`,
      // プレイヤーが保存したYouTubeのCookieを、名前の問い合わせには付けない
      { signal: controller.signal, credentials: "omit" },
    );
    if (!response.ok) throw new Error(`動画の名前を取得できませんでした（${response.status}）`);
    return oEmbedSchema.parse(await response.json()).title;
  } finally {
    clearTimeout(timer);
  }
}
