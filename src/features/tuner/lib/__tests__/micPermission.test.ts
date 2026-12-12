import { classifyMicPermission } from "../micPermission";

describe("classifyMicPermission", () => {
  it.each(["ios", "android", "web"])("%s で許可済みなら granted（依頼記録に関係なく）", (platform) => {
    expect(classifyMicPermission("Granted", false, platform)).toBe("granted");
    expect(classifyMicPermission("Granted", true, platform)).toBe("granted");
  });

  describe("Android", () => {
    it("未依頼で Undetermined なら、説明してから依頼する needsPermission", () => {
      expect(classifyMicPermission("Undetermined", false, "android")).toBe("needsPermission");
    });

    it("1回断られた（Denied）なら、アプリから再依頼できる denied", () => {
      expect(classifyMicPermission("Denied", true, "android")).toBe("denied");
    });

    it("依頼済みなのに Undetermined（2回断られた）なら、設定からしか戻せない blocked", () => {
      expect(classifyMicPermission("Undetermined", true, "android")).toBe("blocked");
    });
  });

  describe("iOS", () => {
    it("Undetermined はOSの記録どおり未決定として扱い、依頼記録が残っていても needsPermission", () => {
      expect(classifyMicPermission("Undetermined", false, "ios")).toBe("needsPermission");
      expect(classifyMicPermission("Undetermined", true, "ios")).toBe("needsPermission");
    });

    it("一度断ると再依頼でダイアログが出ないため、Denied は blocked", () => {
      expect(classifyMicPermission("Denied", true, "ios")).toBe("blocked");
      expect(classifyMicPermission("Denied", false, "ios")).toBe("blocked");
    });
  });
});
