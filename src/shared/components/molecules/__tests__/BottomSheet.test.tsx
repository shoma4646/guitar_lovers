import { render, fireEvent, screen, act } from "@testing-library/react-native";
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  View,
  type AlertButton,
  type KeyboardEventName,
} from "react-native";
import * as fc from "fast-check";
import { isInsideVerticalScroll } from "@/shared/testing/sheetScroll";
import { runAfterSheetsClosed } from "@/shared/lib/openSheets";
import { BottomSheet } from "../BottomSheet";

const mockWindow = { width: 320, height: 568, scale: 2, fontScale: 1 };
const mockInsets = { top: 0, bottom: 34, left: 0, right: 0 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => mockInsets,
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

  it("広い画面ではシートの幅を600までに抑えて中央に寄せる", () => {
    setup(true);
    expect(StyleSheet.flatten(screen.getByTestId("bottom-sheet").props.style)).toMatchObject({
      maxWidth: 600,
      alignSelf: "center",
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

describe("BottomSheet のキーボード表示中の高さ", () => {
  const originalOS = Platform.OS;
  const keyboardEvents = {
    ios: { show: "keyboardWillShow", hide: "keyboardWillHide" },
    android: { show: "keyboardDidShow", hide: "keyboardDidHide" },
  } as const;
  let listeners: Map<KeyboardEventName, Set<(event: unknown) => void>>;

  beforeEach(() => {
    listeners = new Map();
    jest.spyOn(Keyboard, "addListener").mockImplementation((name, listener) => {
      const registered = listeners.get(name) ?? new Set();
      listeners.set(name, registered.add(listener as (event: unknown) => void));
      return { remove: () => registered.delete(listener as (event: unknown) => void) } as unknown as ReturnType<
        typeof Keyboard.addListener
      >;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Platform.OS = originalOS;
    Object.assign(mockWindow, { height: 568 });
    Object.assign(mockInsets, { top: 0, bottom: 34 });
  });

  async function emitKeyboard(type: "show" | "hide", height: number) {
    const name = keyboardEvents[Platform.OS as "ios" | "android"][type];
    const event = { endCoordinates: { screenX: 0, screenY: mockWindow.height - height, width: 320, height } };
    await act(async () => listeners.get(name)?.forEach((listener) => listener(event)));
  }

  function sheetStyle() {
    return StyleSheet.flatten(screen.getByTestId("bottom-sheet").props.style);
  }

  describe.each(["ios", "android"] as const)("%s", (os) => {
    beforeEach(() => {
      Platform.OS = os;
    });

    it("高さの上限からキーボードと上の安全領域の分を引き、隠れると元に戻す", async () => {
      mockInsets.top = 20;
      setup(true);

      await emitKeyboard("show", 216);
      expect(sheetStyle().maxHeight).toBeLessThan(568 - 20 - 216);
      expect(sheetStyle().maxHeight).toBeGreaterThan(300);

      await emitKeyboard("hide", 0);
      expect(sheetStyle().maxHeight).toBeCloseTo(568 * 0.9);
    });

    it("下の余白は、キーボード表示中だけ安全領域の分を除く", async () => {
      setup(true);
      expect(sheetStyle().paddingBottom).toBe(34 + 16);

      await emitKeyboard("show", 216);
      expect(sheetStyle().paddingBottom).toBe(16);

      await emitKeyboard("hide", 0);
      expect(sheetStyle().paddingBottom).toBe(34 + 16);
    });

    function avoidingView() {
      return screen.UNSAFE_getByType(KeyboardAvoidingView).findByType(View);
    }

    async function layoutSheetAt(y: number, height: number) {
      const layout = { x: 0, y, width: 320, height };
      await act(async () => avoidingView().props.onLayout({ persist: () => {}, nativeEvent: { layout } }));
    }

    it("キーボードの高さだけシートを持ち上げ、隠れると画面の下端へ隙間なく戻す", async () => {
      setup(true);
      await layoutSheetAt(178, 390);

      await emitKeyboard("show", 216);
      expect(StyleSheet.flatten(avoidingView().props.style).paddingBottom).toBe(216);

      // Androidの隠れた通知は、画面の下端ではなくステータスバーとナビゲーションバーを除いた高さを返す
      await emitKeyboard("hide", os === "android" ? 72 : 0);
      expect(StyleSheet.flatten(avoidingView().props.style).paddingBottom).toBe(0);
    });

    it("ウィンドウごと縮んで既にキーボードの上にあるときは、二重に持ち上げない", async () => {
      setup(true);
      await layoutSheetAt(20, 568 - 216 - 20);

      await emitKeyboard("show", 216);

      expect(StyleSheet.flatten(avoidingView().props.style).paddingBottom).toBe(0);
    });

    it("表示領域が狭くなったら、シートは上の安全領域を残して縮む", () => {
      mockInsets.top = 20;
      setup(true);

      const [frame] = screen.UNSAFE_getByType(Modal).findAllByType(View);
      expect(StyleSheet.flatten(frame.props.style).paddingTop).toBeGreaterThan(20);
      expect(StyleSheet.flatten(avoidingView().props.style).flexShrink).toBe(1);
      expect(sheetStyle().flexShrink).toBe(1);
    });
  });

  it("キーボードの高さが変わったら、新しい高さに合わせ直す", async () => {
    setup(true);
    await emitKeyboard("show", 216);
    const before = sheetStyle().maxHeight as number;

    await emitKeyboard("show", 260);

    expect(sheetStyle().maxHeight).toBeCloseTo(before - 44);
  });

  it("どの画面・キーボードの高さでも、シートとキーボードの合計が安全領域の下に収まり、元の上限も超えない", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 480, max: 1000 }),
        fc.integer({ min: 0, max: 62 }),
        fc.integer({ min: 100, max: 340 }),
        async (windowHeight, top, keyboardHeight) => {
          mockWindow.height = windowHeight;
          mockInsets.top = top;
          setup(true);
          await emitKeyboard("show", keyboardHeight);

          const maxHeight = sheetStyle().maxHeight as number;
          expect(maxHeight).toBeGreaterThan(0);
          expect(maxHeight + keyboardHeight + top).toBeLessThanOrEqual(windowHeight);
          expect(maxHeight).toBeLessThanOrEqual(windowHeight * 0.9);
          screen.unmount();
        },
      ),
    );
  });

  it("アンマウントするとキーボードの購読をすべて解除する", () => {
    setup(true);
    expect([...listeners.values()].some((registered) => registered.size > 0)).toBe(true);

    screen.unmount();

    expect([...listeners.values()].every((registered) => registered.size === 0)).toBe(true);
  });

  it.each([
    ["ios", "interactive"],
    ["android", "on-drag"],
  ] as const)("%sでは中身をスクロールするとキーボードを閉じられる（%s）", (os, mode) => {
    Platform.OS = os;
    setup(true);

    expect(screen.getByTestId("bottom-sheet-scroll").props.keyboardDismissMode).toBe(mode);
  });
});

describe("runAfterSheetsClosedとの連携", () => {
  const originalOS = Platform.OS;
  const sheet = (visible: boolean, onClose: () => void, hasUnsavedInput = false) => (
    <BottomSheet visible={visible} onClose={onClose} title="t" hasUnsavedInput={hasUnsavedInput}>
      <Text>中身</Text>
    </BottomSheet>
  );

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    Platform.OS = originalOS;
  });

  it.each(["ios", "android"] as const)("%sでは、出ているシートを閉じ終わってから行う", (os) => {
    Platform.OS = os;
    const [onClose, action] = [jest.fn(), jest.fn()];
    const { rerender } = render(sheet(true, onClose));

    runAfterSheetsClosed(action);
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(sheet(false, onClose));
    expect(action).not.toHaveBeenCalled();

    if (os === "ios") act(() => screen.UNSAFE_getByType(Modal).props.onDismiss());
    act(() => jest.advanceTimersByTime(0));
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("iOSで閉じ終わりの通知が来なくても、しばらくしたら行う", () => {
    Platform.OS = "ios";
    const action = jest.fn();
    const { rerender } = render(sheet(true, jest.fn()));
    runAfterSheetsClosed(action);
    rerender(sheet(false, jest.fn()));

    act(() => jest.advanceTimersByTime(900));
    expect(action).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(200));
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("未保存の入力があるシートは閉じない", () => {
    const [onClose, action] = [jest.fn(), jest.fn()];
    const { unmount } = render(sheet(true, onClose, true));
    runAfterSheetsClosed(action);
    act(() => jest.advanceTimersByTime(5000));
    expect(onClose).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();

    unmount();
    act(() => jest.advanceTimersByTime(0));
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("手を付けた入力だけなら、自動では閉じないが、利用者は確認なしで閉じられる", () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const onClose = jest.fn();
    render(
      <BottomSheet visible onClose={onClose} title="t" hasTouchedInput>
        <Text>中身</Text>
      </BottomSheet>,
    );
    runAfterSheetsClosed(jest.fn());
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.press(screen.getByLabelText("閉じる"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it("閉じたままのシートは待たない", () => {
    const action = jest.fn();
    render(sheet(false, jest.fn()));
    runAfterSheetsClosed(action);
    expect(action).toHaveBeenCalledTimes(1);
  });
});
