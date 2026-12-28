/**
 * タイポグラフィトークン
 *
 * Stitch DESIGN.md（modern_guitarist）の Inter ベース体系を採用。
 * - `display-numeric` は Tuner / Metronome 等の高利用度数値表示用（heavy weight + tight tracking）
 * - 値の正本は `typographyTokens.js`
 * - 旧 fontSize エイリアスは互換のため残す
 */

import { fontFamily, textStyles } from "./typographyTokens";

export { fontFamily, textStyles };

export type FontFamilyKey = keyof typeof fontFamily;

export type TextStyleKey = keyof typeof textStyles;

// ===== 旧 fontSize / fontWeight エイリアス（互換維持） =====

/**
 * @deprecated Stitch トークンを使う場合は `textStyles` を参照する。
 * 既存 StyleSheet で `fontSize: fontSize.body` のような利用が残っているため保持。
 */
export const fontSize = {
  caption: 11,
  bodyXs: 12,
  bodySm: 13,
  body: 14,
  bodyLg: 15,
  headingSm: 16,
  headingMd: 18,
  headingLg: 20,
  titleSm: 24,
  titleMd: 28,
  displaySm: 40,
  display: 72,
} as const;

/**
 * @deprecated Stitch トークンを使う場合は `textStyles` の weight を参照する。
 */
export const fontWeight = {
  medium: "500",
  semibold: "600",
  bold: "700",
} as const;

export type FontSizeKey = keyof typeof fontSize;
export type FontWeightKey = keyof typeof fontWeight;
