import fs from "fs";
import path from "path";
import type { ReactElement } from "react";
import { render } from "@testing-library/react-native";
import TabLayout from "@/app/(tabs)/_layout";

type MockTabOptions = {
  title?: string;
  tabBarIcon?: (props: { focused: boolean }) => ReactElement<{ name: string }>;
};

const mockScreenOptions: Record<string, MockTabOptions> = {};

jest.mock("expo-router", () => {
  function Tabs({ children }: { children: React.ReactNode }) {
    return children;
  }
  function Screen({ name, options }: { name: string; options: MockTabOptions }) {
    mockScreenOptions[name] = options;
    return null;
  }
  Tabs.Screen = Screen;
  return { Tabs };
});
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));

describe("下部タブのラベル", () => {
  it("3タブのラベルが日本語の「練習」「進捗」「チューナー」である", () => {
    render(<TabLayout />);

    expect(mockScreenOptions.practice?.title).toBe("練習");
    expect(mockScreenOptions.progress?.title).toBe("進捗");
    expect(mockScreenOptions.tuner?.title).toBe("チューナー");
  });
});

const SRC_DIR = path.join(__dirname, "..");

function listSourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : listSourceFiles(fullPath);
    return entry.name.endsWith(".tsx") ? [fullPath] : [];
  });
}

/** 画面のコードに書かれた IconButton ごとの、アイコン名の候補と要素のソース */
function collectIconButtons(): { file: string; names: string[]; source: string }[] {
  return listSourceFiles(SRC_DIR).flatMap((file) => {
    const code = fs.readFileSync(file, "utf8");
    return [...code.matchAll(/<IconButton\b[\s\S]*?\/>/g)].map(([source]) => {
      const literal = source.match(/\bname="([a-z_]+)"/);
      const expression = source.match(/\bname=\{([^}]*)\}/);
      const names = literal
        ? [literal[1]]
        : [...(expression?.[1].matchAll(/"([a-z_]+)"/g) ?? [])].map((m) => m[1]);
      return { file: path.relative(SRC_DIR, file), names, source };
    });
  });
}

function tabIconName(tab: string): string | undefined {
  return mockScreenOptions[tab]?.tabBarIcon?.({ focused: false }).props.name;
}

describe("下部タブのアイコン", () => {
  it("進捗タブは「最近の記録」ボタンの時計（history）ではなく、推移を表すアイコンを使う", () => {
    render(<TabLayout />);

    expect(tabIconName("progress")).toBe("insights");
  });

  it("3タブのアイコンがすべて別の図柄である", () => {
    render(<TabLayout />);

    const names = ["practice", "progress", "tuner"].map(tabIconName);
    expect(names.every(Boolean)).toBe(true);
    expect(new Set(names).size).toBe(names.length);
  });

  it("画面の IconButton は、そのタブを開くボタンでない限りタブと同じアイコンを使わない", () => {
    render(<TabLayout />);
    const tabs = ["practice", "progress", "tuner"];
    const iconButtons = collectIconButtons();

    const conflicts = iconButtons.flatMap(({ file, names, source }) =>
      tabs
        .filter((tab) => names.includes(tabIconName(tab) ?? ""))
        .filter((tab) => !source.includes(`"/(tabs)/${tab}"`))
        .map((tab) => `${file}: ${tab}タブと同じアイコン「${tabIconName(tab)}」`),
    );

    expect(iconButtons.length).toBeGreaterThan(0);
    expect(iconButtons.every(({ names }) => names.length > 0)).toBe(true);
    expect(conflicts).toEqual([]);
  });
});
