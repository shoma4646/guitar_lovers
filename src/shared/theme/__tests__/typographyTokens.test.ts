import { textStyles } from "../typography";

type TailwindFontSize = [string, { lineHeight: string; letterSpacing: string; fontWeight: string }];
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
    const [size, options] = tailwindFontSize[toKebab(key)];

    expect(parseFloat(size)).toBe(style.fontSize);
    expect(parseFloat(options.lineHeight)).toBe(style.lineHeight);
    expect(parseFloat(options.letterSpacing)).toBe(style.letterSpacing);
    expect(options.fontWeight).toBe(style.fontWeight);
  });

  it("どのトークンも11未満の文字を作らない", () => {
    expect(Math.min(...Object.values(textStyles).map((style) => style.fontSize))).toBe(11);
  });
});
