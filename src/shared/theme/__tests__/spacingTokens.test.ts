import { radius } from "../radius";
import { spacing } from "../spacing";

type TailwindConfig = {
  theme: { borderRadius: Record<string, string>; extend: { spacing: Record<string, string>; borderRadius?: unknown } };
};

const { theme } = jest.requireActual<TailwindConfig>("../../../../tailwind.config.js");

function toPx(source: Record<string, number>): Record<string, string> {
  return Object.fromEntries(Object.entries(source).map(([key, value]) => [key, `${value}px`]));
}

describe("余白と角丸のトークン", () => {
  it("余白は、Tailwindのクラスでも同じ名前が同じ値になり、過不足が無い", () => {
    expect(theme.extend.spacing).toEqual(toPx(spacing));
  });

  it("角丸は、Tailwindのクラスでも同じ名前が同じ値になり、角丸なし以外の余分な名前が無い", () => {
    expect(theme.borderRadius).toEqual({ none: "0px", ...toPx(radius) });
    expect(theme.extend.borderRadius).toBeUndefined();
  });
});
