import { act, renderHook } from "@testing-library/react-native";
import { DeviceEventEmitter, Keyboard } from "react-native";
import { useKeyboardHeight } from "../useKeyboardHeight";

function emitKeyboard(name: string, height: number) {
  act(() => {
    DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: 667 - height, width: 375, height } });
  });
}

afterEach(() => {
  emitKeyboard("keyboardDidHide", 0);
});

describe("useKeyboardHeight", () => {
  it("キーボードが出ている間だけ高さを返す", () => {
    const { result } = renderHook(() => useKeyboardHeight());
    expect(result.current).toBe(0);

    emitKeyboard("keyboardWillShow", 260);
    expect(result.current).toBe(260);

    emitKeyboard("keyboardWillHide", 0);
    expect(result.current).toBe(0);
  });

  it("キーボードが閉じている途中にマウントしても、閉じかけの高さを取り込まない", () => {
    emitKeyboard("keyboardWillShow", 260);
    emitKeyboard("keyboardDidShow", 260);
    emitKeyboard("keyboardWillHide", 0);
    expect(Keyboard.metrics()?.height).toBe(260);

    const { result } = renderHook(() => useKeyboardHeight());
    expect(result.current).toBe(0);

    emitKeyboard("keyboardDidHide", 0);
    expect(result.current).toBe(0);
  });
});
