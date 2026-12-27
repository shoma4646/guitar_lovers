import * as fc from "fast-check";
import { findDuplicatePhraseName } from "../phraseName";

const ARCHIVED_AT = "2026-01-01T00:00:00.000Z";

describe("findDuplicatePhraseName", () => {
  it("保存済みのフレーズと同じ名前なら、そのフレーズを返す", () => {
    const solo = { name: "ソロ" };
    expect(findDuplicatePhraseName("ソロ", [{ name: "イントロ" }, solo])).toBe(solo);
  });

  it("入力の前後の空白は無視して比べる", () => {
    expect(findDuplicatePhraseName(" ソロ　", [{ name: "ソロ" }])).toEqual({ name: "ソロ" });
  });

  it("名前が違えば返さない", () => {
    expect(findDuplicatePhraseName("ソロ2", [{ name: "ソロ" }])).toBeUndefined();
  });

  it("空文字や空白だけの名前は重複として扱わない", () => {
    const phrases = [{ name: "" }, { name: "ソロ" }];
    expect(findDuplicatePhraseName("", phrases)).toBeUndefined();
    expect(findDuplicatePhraseName("   ", phrases)).toBeUndefined();
  });

  it("アーカイブ済みのフレーズとだけ同名なら返さない", () => {
    expect(findDuplicatePhraseName("ソロ", [{ name: "ソロ", archivedAt: ARCHIVED_AT }])).toBeUndefined();
  });

  it("アーカイブ済みと未アーカイブの両方に同名があれば、未アーカイブの方を返す", () => {
    const active = { name: "ソロ" };
    expect(findDuplicatePhraseName("ソロ", [{ name: "ソロ", archivedAt: ARCHIVED_AT }, active])).toBe(active);
  });

  it("前後に空白を足した名前でも、未アーカイブの同名フレーズを必ず見つける", () => {
    const whitespace = fc.constantFrom(" ", "\t", "　");
    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }).filter((s) => s.trim() !== ""),
        fc.array(whitespace, { maxLength: 3 }),
        fc.array(whitespace, { maxLength: 3 }),
        (name, before, after) => {
          const stored = { name: name.trim() };
          const typed = `${before.join("")}${name}${after.join("")}`;
          return findDuplicatePhraseName(typed, [stored]) === stored;
        },
      ),
    );
  });
});
