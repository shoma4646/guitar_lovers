/**
 * 文字サイズのトークンの正本
 *
 * TypeScript 側（`typography.ts`）と Tailwind 側（`tailwind.config.js`）の両方がこのファイルを読む。
 * `tailwind.config.js` は Node が直接評価するため TS を読めず、ここだけ CommonJS にしている。
 */

/** Inter フォントファミリー（expo-font で読み込む登録名） */
const fontFamily = /** @type {const} */ ({
  /** 通常テキスト */
  inter: "Inter",
  /** 数値表示専用（tabular lining figures 想定） */
  interTabular: "Inter",
});

/**
 * Stitch タイポグラフィ階段（fontSize / lineHeight / letterSpacing / weight をまとめる）
 *
 * RN の Text で使う場合は spread で展開:
 *   <Text style={textStyles.headlineLg}>...</Text>
 */
const textStyles = /** @type {const} */ ({
  /** 64px / 800 — Tuner などのノート表示 */
  displayNumeric: {
    fontFamily: fontFamily.interTabular,
    fontSize: 64,
    fontWeight: "800",
    lineHeight: 64,
    letterSpacing: -2.56, // -0.04em × 64
  },
  /** 32px / 700 — 画面タイトル */
  headlineXl: {
    fontFamily: fontFamily.inter,
    fontSize: 32,
    fontWeight: "700",
    lineHeight: 38.4, // 1.2
    letterSpacing: -0.64, // -0.02em × 32
  },
  /** 24px / 700 — セクション見出し */
  headlineLg: {
    fontFamily: fontFamily.inter,
    fontSize: 24,
    fontWeight: "700",
    lineHeight: 31.2, // 1.3
    letterSpacing: 0,
  },
  /** 18px / 400 — 強調本文 */
  bodyLg: {
    fontFamily: fontFamily.inter,
    fontSize: 18,
    fontWeight: "400",
    lineHeight: 27, // 1.5
    letterSpacing: 0,
  },
  /** 16px / 400 — 本文 */
  bodyMd: {
    fontFamily: fontFamily.inter,
    fontSize: 16,
    fontWeight: "400",
    lineHeight: 24, // 1.5
    letterSpacing: 0,
  },
  /** 13px / 600 — 1行の小ラベル・タブラベル（行の高さ=文字サイズのため折り返す文には使わない） */
  labelSm: {
    fontFamily: fontFamily.inter,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 13, // 1
    letterSpacing: 0.26, // 0.02em × 13
  },
  /** 13px / 400 — 折り返しうる補足・説明文 */
  caption: {
    fontFamily: fontFamily.inter,
    fontSize: 13,
    fontWeight: "400",
    lineHeight: 18,
    letterSpacing: 0,
  },
  /**
   * 11px / 600 — 数値や見出しに添える補助ラベル。画面に出す文字の最小サイズ。
   * Androidでは、書体名があると600の太さが標準に落ち、行の高さは文字の拡大の上限を超えて伸びるため、どちらも持たせない
   */
  labelXs: {
    fontSize: 11,
    fontWeight: "600",
  },
});

/**
 * camelCase のトークンを Tailwind の fontSize の形（kebab-case のキー）へ変換する
 * @param {Record<string, { fontSize: number, fontWeight: string, lineHeight?: number, letterSpacing?: number }>} source 文字サイズのトークン
 * @returns {Record<string, [string, { fontWeight: string, lineHeight?: string, letterSpacing?: string }]>} Tailwind の fontSize
 */
function toTailwindFontSizes(source) {
  return Object.fromEntries(
    Object.entries(source).map(([key, style]) => [
      key.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase(),
      [
        `${style.fontSize}px`,
        {
          fontWeight: style.fontWeight,
          ...(style.lineHeight && { lineHeight: `${style.lineHeight}px` }),
          ...(style.letterSpacing && { letterSpacing: `${style.letterSpacing}px` }),
        },
      ],
    ]),
  );
}

module.exports = { fontFamily, textStyles, toTailwindFontSizes };
