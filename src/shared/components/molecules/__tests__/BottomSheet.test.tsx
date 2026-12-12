import { render, fireEvent, screen, act } from "@testing-library/react-native";
import { Alert, Keyboard, Modal, Platform, StyleSheet, Text, type AlertButton } from "react-native";
import { isInsideVerticalScroll } from "@/shared/testing/sheetScroll";
import { BottomSheet } from "../BottomSheet";

const mockWindow = { width: 320, height: 568, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));

function setup(visible: boolean, onClose = jest.fn()) {
  render(
    <BottomSheet visible={visible} onClose={onClose} title="最近の記録">
      <Text>中身</Text>
    </BottomSheet>,
  );
  return { onClose };
}

describe("BottomSheet", () => {
  it("visibleがtrueならタイトルと中身を表示する", () => {
    setup(true);
    expect(screen.getByText("最近の記録")).toBeTruthy();
    expect(screen.getByText("中身")).toBeTruthy();
  });

  it("visibleがfalseなら中身を表示しない", () => {
    setup(false);
    expect(screen.queryByText("中身")).toBeNull();
  });

  it("背景をタップするとonCloseを呼ぶ", () => {
    const { onClose } = setup(true);
    fireEvent.press(screen.getByTestId("bottom-sheet-backdrop", { includeHiddenElements: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe("読み上げ", () => {
    it("「閉じる」として読まれるのは右上のボタン1つだけ", () => {
      setup(true);
      expect(screen.getAllByLabelText("閉じる")).toHaveLength(1);
      expect(screen.getByRole("button", { name: "閉じる" })).toBeTruthy();
    });

    it("背景は読み上げの対象から外れている", () => {
      setup(true);
      const backdrop = screen.getByTestId("bottom-sheet-backdrop", { includeHiddenElements: true });
      expect(backdrop.props.accessible).toBe(false);
      expect(backdrop.props.importantForAccessibility).toBe("no");
      expect(backdrop.props.accessibilityElementsHidden).toBe(true);
      expect(backdrop.props.accessibilityRole).toBeUndefined();
      expect(backdrop.props.accessibilityLabel).toBeUndefined();
    });
  });

  describe("キーボード表示中の背景タップ", () => {
    let isVisibleSpy: jest.SpyInstance;
    let dismissSpy: jest.SpyInstance;

    beforeEach(() => {
      isVisibleSpy = jest.spyOn(Keyboard, "isVisible");
      dismissSpy = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
    });

    afterEach(() => {
      isVisibleSpy.mockRestore();
      dismissSpy.mockRestore();
    });

    it("キーボードが出ていれば、キーボードを閉じるだけでonCloseは呼ばない", () => {
      isVisibleSpy.mockReturnValue(true);
      const { onClose } = setup(true);

      fireEvent.press(screen.getByTestId("bottom-sheet-backdrop", { includeHiddenElements: true }));

      expect(dismissSpy).toHaveBeenCalledTimes(1);
      expect(onClose).not.toHaveBeenCalled();
    });

    it("キーボードが出ていなければ、今まで通りonCloseを呼ぶ", () => {
      isVisibleSpy.mockReturnValue(false);
      const { onClose } = setup(true);

      fireEvent.press(screen.getByTestId("bottom-sheet-backdrop", { includeHiddenElements: true }));

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(dismissSpy).not.toHaveBeenCalled();
    });

    it("右上の閉じるボタンは、キーボード表示中でもonCloseを呼ぶ", () => {
      isVisibleSpy.mockReturnValue(true);
      const { onClose } = setup(true);
      fireEvent.press(screen.getByLabelText("閉じる"));

      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("Androidの戻るキー（onRequestClose）は、キーボード表示中でもonCloseを呼ぶ", () => {
      isVisibleSpy.mockReturnValue(true);
      const { onClose } = setup(true);

      act(() => screen.UNSAFE_getByType(Modal).props.onRequestClose());

      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("VoiceOverの閉じる操作（2本指でZ）は、キーボード表示中でもonCloseを呼ぶ", () => {
      isVisibleSpy.mockReturnValue(true);
      const { onClose } = setup(true);

      fireEvent(screen.getByTestId("bottom-sheet"), "accessibilityEscape");

      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("VoiceOverの閉じる操作（2本指でZ）でonCloseを1回呼ぶ", () => {
    const { onClose } = setup(true);
    fireEvent(screen.getByTestId("bottom-sheet"), "accessibilityEscape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("閉じるボタンからもonCloseを呼べる", () => {
    const { onClose } = setup(true);
    fireEvent.press(screen.getByLabelText("閉じる"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe("長い見出し", () => {
    it("見出しは既定で2行まで、縮んで閉じるボタンを押し出さない", () => {
      setup(true);
      const title = screen.getByTestId("bottom-sheet-title");
      expect(title.props.numberOfLines).toBe(2);
      expect(StyleSheet.flatten(title.props.style).flexShrink).toBeGreaterThanOrEqual(1);
    });

    it("見出し行は高さ固定ではなく最小44で、折り返した分だけ伸びる", () => {
      setup(true);
      const header = StyleSheet.flatten(screen.getByTestId("bottom-sheet-header").props.style);
      expect(header.height).toBeUndefined();
      expect(header.minHeight).toBe(44);
    });

    it("titleNumberOfLinesで最大行数を変えられる", () => {
      render(
        <BottomSheet visible onClose={jest.fn()} title="t" titleNumberOfLines={1}>
          <Text>中身</Text>
        </BottomSheet>,
      );
      expect(screen.getByTestId("bottom-sheet-title").props.numberOfLines).toBe(1);
    });
  });

  describe("onDismissed", () => {
    const originalOS = Platform.OS;

    afterEach(() => {
      Platform.OS = originalOS;
    });

    function renderSheet(visible: boolean, onDismissed: () => void) {
      return (
        <BottomSheet visible={visible} onClose={jest.fn()} title="t" onDismissed={onDismissed}>
          <Text>中身</Text>
        </BottomSheet>
      );
    }

    it("iOSではModalが閉じ終わったとき（onDismiss）に呼ぶ", () => {
      Platform.OS = "ios";
      const onDismissed = jest.fn();
      const { rerender } = render(renderSheet(true, onDismissed));

      rerender(renderSheet(false, onDismissed));
      expect(onDismissed).not.toHaveBeenCalled();

      act(() => screen.UNSAFE_getByType(Modal).props.onDismiss());
      expect(onDismissed).toHaveBeenCalledTimes(1);
    });

    it("iOS以外ではModalのonDismissが無いため、閉じた時点で1回だけ呼ぶ", () => {
      Platform.OS = "android";
      const onDismissed = jest.fn();
      const { rerender } = render(renderSheet(false, onDismissed));
      expect(onDismissed).not.toHaveBeenCalled();

      rerender(renderSheet(true, onDismissed));
      rerender(renderSheet(false, onDismissed));
      rerender(renderSheet(false, onDismissed));

      expect(onDismissed).toHaveBeenCalledTimes(1);
      expect(screen.UNSAFE_getByType(Modal).props.onDismiss).toBeUndefined();
    });
  });

  describe("シートの高さの上限", () => {
    it("ウィンドウの高さ×既定の割合（0.9）の数値で上限を持つ", () => {
      setup(true);
      const sheet = StyleSheet.flatten(screen.getByTestId("bottom-sheet").props.style);
      expect(typeof sheet.maxHeight).toBe("number");
      expect(sheet.maxHeight).toBeLessThanOrEqual(568 * 0.9);
      expect(sheet.maxHeight).toBeCloseTo(568 * 0.9);
    });

    it("maxHeightRatioを渡すとウィンドウの高さ×その割合を上限にする", () => {
      render(
        <BottomSheet visible onClose={jest.fn()} title="t" maxHeightRatio={0.5}>
          <Text>中身</Text>
        </BottomSheet>,
      );
      const sheet = StyleSheet.flatten(screen.getByTestId("bottom-sheet").props.style);
      expect(sheet.maxHeight).toBeCloseTo(568 * 0.5);
    });
  });
});

describe("BottomSheet の中身のスクロール", () => {
  it("既定では中身を縦スクロールの中に描き、上限の高さに合わせて縮める", () => {
    setup(true);

    expect(isInsideVerticalScroll(screen.getByText("中身"))).toBe(true);
    const scroll = screen.getByTestId("bottom-sheet-scroll");
    expect(StyleSheet.flatten(scroll.props.style).flexShrink).toBe(1);
  });

  it("入力欄にキーボードが出ていても、中のボタンは1回のタップで押せる", () => {
    setup(true);

    expect(screen.getByTestId("bottom-sheet-scroll").props.keyboardShouldPersistTaps).toBe("handled");
  });

  it("scrollable={false}なら中身をスクロールで包まない（中身が自前でスクロールを持つシート向け）", () => {
    render(
      <BottomSheet visible onClose={jest.fn()} title="t" scrollable={false}>
        <Text>中身</Text>
      </BottomSheet>,
    );

    expect(screen.queryByTestId("bottom-sheet-scroll")).toBeNull();
    expect(isInsideVerticalScroll(screen.getByText("中身"))).toBe(false);
  });

  it("footerはスクロールの外、シートの下端に描く", () => {
    render(
      <BottomSheet visible onClose={jest.fn()} title="t" footer={<Text>下端のボタン</Text>}>
        <Text>中身</Text>
      </BottomSheet>,
    );

    expect(isInsideVerticalScroll(screen.getByText("中身"))).toBe(true);
    expect(isInsideVerticalScroll(screen.getByText("下端のボタン"))).toBe(false);
    const sheetChildren = screen.getByTestId("bottom-sheet").children;
    const lastChild = sheetChildren[sheetChildren.length - 1];
    expect(typeof lastChild === "string" ? null : lastChild.props.testID).toBe("bottom-sheet-footer");
  });
});

describe("BottomSheet の未保存の入力（hasUnsavedInput）", () => {
  let alertSpy: jest.SpyInstance;
  let isVisibleSpy: jest.SpyInstance;
  let dismissSpy: jest.SpyInstance;

  beforeEach(() => {
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    isVisibleSpy = jest.spyOn(Keyboard, "isVisible").mockReturnValue(false);
    dismissSpy = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
    isVisibleSpy.mockRestore();
    dismissSpy.mockRestore();
  });

  function renderWithInput(hasUnsavedInput: boolean) {
    const onClose = jest.fn();
    render(
      <BottomSheet visible onClose={onClose} title="t" hasUnsavedInput={hasUnsavedInput}>
        <Text>中身</Text>
      </BottomSheet>,
    );
    return { onClose };
  }

  const closeRoutes: [string, () => void][] = [
    ["背景", () => fireEvent.press(screen.getByTestId("bottom-sheet-backdrop", { includeHiddenElements: true }))],
    ["右上の閉じる", () => fireEvent.press(screen.getByLabelText("閉じる"))],
    ["Androidの戻る（onRequestClose）", () => act(() => screen.UNSAFE_getByType(Modal).props.onRequestClose())],
    ["VoiceOverの2本指Z（onAccessibilityEscape）", () => fireEvent(screen.getByTestId("bottom-sheet"), "accessibilityEscape")],
  ];

  function pressAlertButton(text: string) {
    const buttons = alertSpy.mock.calls[0][2] as AlertButton[];
    const button = buttons.find((b) => b.text === text);
    act(() => button?.onPress?.());
  }

  it.each(closeRoutes)("trueのとき%sで閉じようとすると、確認を出してonCloseは呼ばない", (_, close) => {
    const { onClose } = renderWithInput(true);

    close();

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0][0]).toBe("入力した内容を破棄しますか？");
    const buttons = alertSpy.mock.calls[0][2] as AlertButton[];
    expect(buttons.map((b) => [b.text, b.style])).toEqual([
      ["編集を続ける", "cancel"],
      ["破棄する", "destructive"],
    ]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each(closeRoutes)("trueのとき%sの確認で「破棄する」を押すとonCloseを1回呼ぶ", (_, close) => {
    const { onClose } = renderWithInput(true);

    close();
    pressAlertButton("破棄する");

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("確認で「編集を続ける」を押すと閉じない", () => {
    const { onClose } = renderWithInput(true);

    fireEvent.press(screen.getByLabelText("閉じる"));
    pressAlertButton("編集を続ける");

    expect(onClose).not.toHaveBeenCalled();
  });

  it.each(closeRoutes)("falseのとき%sでは確認を出さずにonCloseを1回呼ぶ", (_, close) => {
    const { onClose } = renderWithInput(false);

    close();

    expect(alertSpy).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("trueでもキーボード表示中の背景タップは、キーボードを閉じるだけで確認も出さない", () => {
    isVisibleSpy.mockReturnValue(true);
    const { onClose } = renderWithInput(true);

    fireEvent.press(screen.getByTestId("bottom-sheet-backdrop", { includeHiddenElements: true }));

    expect(dismissSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("BottomSheet の見出し", () => {
  it("タイトルは読み上げで見出しとして扱われる", () => {
    setup(true);
    expect(screen.getByRole("header", { name: "最近の記録" })).toBeTruthy();
  });
});
