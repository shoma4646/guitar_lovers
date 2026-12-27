import * as fc from "fast-check";
import { redirectSystemPath } from "@/app/+native-intent";

describe("redirectSystemPath", () => {
  it.each([
    "guitar-lovers://tuner",
    "guitar-lovers:///settings",
    "guitar-lovers://tuner?x=1",
    "/(tabs)/tuner",
    "guitar-lovers:///",
    "/",
  ])("起動時のリンク%sは練習タブのパスに置き換える", (path) => {
    expect(redirectSystemPath({ path, initial: true })).toBe("/");
  });

  it.each(["guitar-lovers://tuner", "guitar-lovers:///settings", "/(tabs)/tuner"])(
    "起動中に届いたリンク%sは無視して今の画面に留める",
    (path) => {
      expect(redirectSystemPath({ path, initial: false })).toBeNull();
    },
  );

  it("URLとして解釈できないリンクやnullでも例外を投げず、起動時は練習タブのパスを返す", () => {
    const unreadable = {
      toString() {
        throw new Error("読めないリンク");
      },
    } as unknown as string;

    expect(redirectSystemPath({ path: unreadable, initial: true })).toBe("/");
    expect(redirectSystemPath({ path: null, initial: true })).toBe("/");
  });

  it("どんな文字列が届いても、起動時は練習タブ・起動中は無視のどちらかになる", () => {
    fc.assert(
      fc.property(fc.string(), fc.boolean(), (path, initial) => {
        expect(redirectSystemPath({ path, initial })).toBe(initial ? "/" : null);
      }),
    );
  });
});
