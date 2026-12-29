/**
 * 余白と角丸のトークンの正本
 *
 * TypeScript 側（`spacing.ts`・`radius.ts`）と Tailwind 側（`tailwind.config.js`）の両方がこのファイルを読む。
 * `tailwind.config.js` は Node が直接評価するため TS を読めず、ここだけ CommonJS にしている。
 */

/** 余白 */
const spacing = /** @type {const} */ ({
  /** 4px */
  xs: 4,
  /** 8px */
  sm: 8,
  /** 12px */
  md: 12,
  /** 16px 標準余白 */
  lg: 16,
  /** 20px モバイル外マージン */
  xl: 20,
  /** 24px */
  "2xl": 24,
  /** 32px セクション間余白 */
  "3xl": 32,
  /** 40px */
  "4xl": 40,
  /** 80px ヒーロー余白 */
  "5xl": 80,
});

/** 角丸 */
const radius = /** @type {const} */ ({
  /** 4px ドット・小バッジ */
  xs: 4,
  /** 8px チップ・小カード */
  sm: 8,
  /** 12px 標準カード */
  md: 12,
  /** 14px カード（最頻） */
  lg: 14,
  /** 18px 大きめカード */
  xl: 18,
  /** 22px ヒーローカード */
  "2xl": 22,
  /** 28px ピル状ボタン */
  pill: 28,
  /** 9999 円形 */
  full: 9999,
});

/**
 * 数値のトークンを Tailwind 用の px 表記へ変換する
 * @param {Record<string, number>} source 余白か角丸のトークン
 * @returns {Record<string, string>} 同じキーで値を px 表記にしたもの
 */
function toTailwindPx(source) {
  return Object.fromEntries(Object.entries(source).map(([key, value]) => [key, `${value}px`]));
}

module.exports = { spacing, radius, toTailwindPx };
