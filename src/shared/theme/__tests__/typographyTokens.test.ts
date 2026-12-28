import { textStyles } from "../typography";

type TailwindFontSize = [string, { fontWeight: string; lineHeight?: string; letterSpacing?: string }];
type TextStyleToken = { fontSize: number; fontWeight: string; lineHeight?: number; letterSpacing?: number };
type TailwindConfig = { theme: { extend: { fontSize: Record<string, TailwindFontSize> } } };

const { fontSize: tailwindFontSize } = jest.requireActual<TailwindConfig>("../../../../tailwind.config.js").theme.extend;

function toKebab(key: string): string {
  return key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

describe("文字サイズのトークン", () => {
  it("Tailwindのクラスは、StyleSheetで使うトークンと名前の過不足が無い", () => {
    expect(Object.keys(tailwindFontSize).sort()).toEqual(Object.keys(textStyles).map(toKebab).sort());
  });

  it.each(Object.entries(textStyles))("%sは、Tailwindのクラスでも同じ大きさ・行の高さ・字間・太さになる", (key, style) => {
    const { fontSize, fontWeight, lineHeight, letterSpacing }: TextStyleToken = style;

    expect(tailwindFontSize[toKebab(key)]).toEqual([
      `${fontSize}px`,
      {
        fontWeight,
        ...(lineHeight ? { lineHeight: `${lineHeight}px` } : {}),
        ...(letterSpacing ? { letterSpacing: `${letterSpacing}px` } : {}),
      },
    ]);
  });

  it("補助ラベルは、Androidで太さと行の高さが崩れる書体名と行の高さを持たない", () => {
    expect(textStyles.labelXs).toEqual({ fontSize: 11, fontWeight: "600" });
  });

  it("どのトークンも11未満の文字を作らない", () => {
    expect(Math.min(...Object.values(textStyles).map((style) => style.fontSize))).toBe(11);
  });
});
