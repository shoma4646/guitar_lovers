/** YouTube上の名前がまだ分からない動画に付ける、仮の名前 */
export function provisionalVideoTitle(videoId: string): string {
  return `YouTube動画 (${videoId})`;
}

/** 動画の名前が仮のまま（または空）か */
export function isProvisionalVideoTitle(title: string, videoId: string): boolean {
  return title === "" || title === provisionalVideoTitle(videoId);
}
