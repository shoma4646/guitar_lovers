/** @type {import('tailwindcss').Config} */
/**
 * NativeWind v4 のテーマ拡張。
 *
 * 色の正本は `src/shared/theme/tokens.js`。文字サイズの正本は `src/shared/theme/typographyTokens.js`。
 * 余白と角丸の正本は `src/shared/theme/spacingTokens.js`。ここでは Tailwind の形式へ変換して展開するだけで、値を直接書かない。
 * どちらかを変更したら Metro のキャッシュを落とす（`npx expo start -c`）。
 */
const { colors, toKebabColors } = require("./src/shared/theme/tokens");
const { radius, spacing, toTailwindPx } = require("./src/shared/theme/spacingTokens");
const { textStyles, toTailwindFontSizes } = require("./src/shared/theme/typographyTokens");

module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    // extendに入れると、Tailwindの既定の角丸（rounded・rounded-3xl）がトークンと混ざって残る
    borderRadius: { none: "0px", ...toTailwindPx(radius) },
    extend: {
      colors: {
        ...toKebabColors(colors),
      },

      spacing: toTailwindPx(spacing),

      fontFamily: {
        // expo-font で `Inter` 名で登録する想定
        inter: ["Inter"],
        "display-numeric": ["Inter"],
        "headline-xl": ["Inter"],
        "headline-lg": ["Inter"],
        "body-lg": ["Inter"],
        "body-md": ["Inter"],
        "label-sm": ["Inter"],
      },

      fontSize: toTailwindFontSizes(textStyles),

      boxShadow: {
        // Level 1 — カード
        layered: "0 4px 12px rgba(0,0,0,0.03), 0 1px 2px rgba(0,0,0,0.02)",
        // Level 2 — モーダル
        elevated: "0 12px 32px rgba(0,0,0,0.08)",
      },
    },
  },
  plugins: [],
};
