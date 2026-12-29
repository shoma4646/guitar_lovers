import { useEffect } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { ScreenFrame } from "../ScreenFrame";

const mockWindow = { width: 393, height: 852, scale: 3, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock("react-native-safe-area-context", () => {
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
  };
});

function renderFrame(props: { scrollWhenOverflow?: boolean } = {}) {
  render(
    <ScreenFrame {...props}>
      <Text>中身</Text>
    </ScreenFrame>,
  );
}

function scrollView() {
  return screen.getByTestId("screen-frame-scroll");
}

describe("ScreenFrame のスクロール切り替え", () => {
  beforeEach(() => {
    mockWindow.height = 852;
    mockWindow.fontScale = 1;
  });

  it("高さ852・文字サイズ標準なら1画面に収め、スクロールさせず中身を画面の高さに固定する", () => {
    renderFrame();
    expect(scrollView().props.scrollEnabled).toBe(false);
    expect(StyleSheet.flatten(scrollView().props.contentContainerStyle)).toEqual({ flex: 1 });
  });

  it("高さ852でも文字サイズ1.35倍ならスクロールへ切り替える", () => {
    mockWindow.fontScale = 1.35;
    renderFrame();
    expect(scrollView().props.scrollEnabled).toBe(true);
    expect(StyleSheet.flatten(scrollView().props.contentContainerStyle)).toEqual({ flexGrow: 1 });
  });

  it("文字サイズ1.15倍までは1画面のまま", () => {
    mockWindow.fontScale = 1.15;
    renderFrame();
    expect(scrollView().props.scrollEnabled).toBe(false);
  });

  it("高さが足りない端末では文字サイズ標準でもスクロールへ切り替える", () => {
    mockWindow.height = 667;
    renderFrame();
    expect(scrollView().props.scrollEnabled).toBe(true);
  });

  it("scrollWhenOverflow=false なら収まらなくても画面全体はスクロールさせない（子がスクロール領域を持つ）", () => {
    mockWindow.fontScale = 1.35;
    renderFrame({ scrollWhenOverflow: false });
    expect(scrollView().props.scrollEnabled).toBe(false);
    expect(StyleSheet.flatten(scrollView().props.contentContainerStyle)).toEqual({ flex: 1 });
  });
});

it("広い画面では中身の幅を600までに抑えて中央に寄せる", () => {
  renderFrame();
  expect(StyleSheet.flatten(screen.getByTestId("screen-frame-content").props.style)).toMatchObject({
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
  });
});

describe("ScreenFrame とキーボード", () => {
  it.each([
    { label: "1画面に収まる端末", height: 852 },
    { label: "スクロールする端末", height: 667 },
  ])("$label でも、キーボード表示中に中のボタン（シート内を含む）を1回のタップで押せる", ({ height }) => {
    mockWindow.height = height;
    mockWindow.fontScale = 1;
    renderFrame();
    expect(scrollView().props.keyboardShouldPersistTaps).toBe("handled");
  });
});

describe("ScreenFrame の子の作り直し", () => {
  it.each([
    { label: "高さ667", height: 667, fontScale: 1 },
    { label: "文字サイズ1.35倍", height: 852, fontScale: 1.35 },
    { label: "1画面に収まる端末", height: 852, fontScale: 1 },
  ])("$label で scrollWhenOverflow を切り替えても、子はマウントし直されない", ({ height, fontScale }) => {
    mockWindow.height = height;
    mockWindow.fontScale = fontScale;
    const lifecycle = { mounts: 0, unmounts: 0 };
    function Child() {
      useEffect(() => {
        lifecycle.mounts += 1;
        return () => {
          lifecycle.unmounts += 1;
        };
      }, []);
      return <Text>中身</Text>;
    }
    const frame = (scrollWhenOverflow: boolean) => (
      <ScreenFrame scrollWhenOverflow={scrollWhenOverflow}>
        <Child />
      </ScreenFrame>
    );

    const { rerender } = render(frame(true));
    rerender(frame(false));
    rerender(frame(true));

    expect(lifecycle).toEqual({ mounts: 1, unmounts: 0 });
    expect(screen.UNSAFE_getAllByType(ScrollView)).toHaveLength(1);
  });
});

describe("ScreenFrame のスクロールが無効に戻るときの位置", () => {
  let scrollToSpy: jest.SpyInstance;

  beforeEach(() => {
    mockWindow.height = 667;
    mockWindow.fontScale = 1;
    scrollToSpy = jest.spyOn(ScrollView.prototype, "scrollTo");
  });

  afterEach(() => {
    scrollToSpy.mockRestore();
  });

  function frame(scrollWhenOverflow: boolean) {
    return (
      <ScreenFrame scrollWhenOverflow={scrollWhenOverflow}>
        <Text>中身</Text>
      </ScreenFrame>
    );
  }

  it("スクロールできる状態から無効にすると、先頭へアニメーションなしで戻す", () => {
    const { rerender } = render(frame(true));
    scrollToSpy.mockClear();

    rerender(frame(false));

    expect(scrollToSpy).toHaveBeenCalledTimes(1);
    expect(scrollToSpy).toHaveBeenCalledWith({ y: 0, animated: false });
  });

  it("スクロールできる状態のまま再描画されても、スクロール位置は動かさない", () => {
    const { rerender } = render(frame(true));
    scrollToSpy.mockClear();

    rerender(frame(true));

    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it("1画面に収まる端末では切り替えてもスクロール位置は動かさない", () => {
    mockWindow.height = 852;
    const { rerender } = render(frame(true));
    rerender(frame(false));

    expect(scrollToSpy).not.toHaveBeenCalled();
  });
});
