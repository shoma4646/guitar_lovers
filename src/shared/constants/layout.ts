/**
 * 画面レイアウトの基準値
 *
 * 各タブは縦スクロールなしで1画面に収める方針のため、高さ予算の前提をここに集約する。
 */

import { textStyles } from "@/shared/theme/typography";

/** 標準の文字サイズでの、タブバーのうちホームインジケータを除いた高さ */
export const TAB_BAR_CONTENT_HEIGHT = 56;

/** タブバー上端の罫線からタブ項目までの余白 */
export const TAB_BAR_PADDING_TOP = 2;

/** タブ項目の上下に React Navigation（uikit 形式）が付ける余白。ライブラリ固定値で、こちらからは変えられない */
export const TAB_ITEM_VERTICAL_PADDING = 5;

/** 選択中タブのアイコン背景（楕円）の幅 */
export const TAB_ICON_PILL_WIDTH = 56;

/** 選択中タブのアイコン背景（楕円）の高さ。ライブラリ既定のアイコン枠の高さと同じにして縦の配置を変えない */
export const TAB_ICON_PILL_HEIGHT = 28;

/** タブのアイコンとラベルの間隔 */
export const TAB_LABEL_MARGIN_TOP = 3;

/** タブのラベルの文字サイズ拡大の上限。これ以上拡大すると、1タブの幅に「チューナー」が入らない */
export const TAB_LABEL_MAX_FONT_SIZE_MULTIPLIER = 1.3;

/**
 * ラベルの拡大率から、タブバーのうちホームインジケータを除いた高さを返す
 * @param labelScale - ラベルの文字サイズの倍率。標準より小さくても高さは縮めない
 */
export function tabBarContentHeight(labelScale: number): number {
  const scale = Math.min(Math.max(labelScale, 1), TAB_LABEL_MAX_FONT_SIZE_MULTIPLIER);
  return TAB_BAR_CONTENT_HEIGHT + textStyles.labelSm.lineHeight * (scale - 1);
}

/** 1画面に収めるために最低限必要な作業領域の高さ。これを下回る端末ではスクロールへ切り替える */
export const MIN_ONE_SCREEN_BUDGET = 680;

/** 作業領域の高さがこれを下回る端末では、主な操作が隠れないように動画・メーター・間隔を詰める */
export const COMPACT_LAYOUT_BUDGET = 660;

/** 練習中（練習中バーと「前回・卒業まで」の行が増える）に1画面へ収めるために必要な作業領域の高さ */
export const MIN_ONE_SCREEN_BUDGET_WHILE_PRACTICING = 740;

/** 開いている動画の保存済みフレーズの行が出ているときに、1画面へ収めるために必要な作業領域の高さ */
export const MIN_ONE_SCREEN_BUDGET_WITH_VIDEO_PHRASES = 760;

/** ScreenFrameの左右パディング。フルブリード表示したい要素はこの値ぶん逆マージンで打ち消す */
export const SCREEN_HORIZONTAL_PADDING = 16;

/** スマートフォンの縦向きの画面幅の上限。1画面に収めるための作業領域の高さは、この幅までの動画の高さを前提に決めている */
export const PHONE_MAX_WIDTH = 440;

/** 本文・シート・動画の最大幅。タブレットや開いた折りたたみ端末では、これを超えた分を左右の余白にする */
export const CONTENT_MAX_WIDTH = 600;

/** 本文の幅をCONTENT_MAX_WIDTHまでに抑え、広い画面では中央に寄せるスタイル */
export const contentWidthStyle = {
  width: "100%",
  maxWidth: CONTENT_MAX_WIDTH,
  alignSelf: "center",
} as const;

/** 1画面レイアウトを保てる文字サイズ倍率の上限。これを超える文字サイズ設定ではスクロールへ切り替える */
export const MAX_ONE_SCREEN_FONT_SCALE = 1.15;

/** 大きな数値表示（BPM・回数・音名）の文字サイズ拡大の上限。これ以上拡大すると1画面の高さ予算を大きく崩す */
export const NUMERIC_MAX_FONT_SIZE_MULTIPLIER = 1.3;
