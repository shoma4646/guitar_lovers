import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { usePausePlayerOnBlur } from "../usePausePlayerOnBlur";

let focusEffect: (() => void | (() => void)) | null = null;

const originalCurrentState = AppState.currentState;

/** react-native の jest モックでは currentState が関数のため、実機と同じ文字列に差し替える */
function setAppState(state: AppStateStatus): void {
  Object.defineProperty(AppState, "currentState", { value: state, configurable: true, writable: true });
}

afterEach(() => {
  Object.defineProperty(AppState, "currentState", { value: originalCurrentState, configurable: true, writable: true });
});

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    focusEffect = effect;
  },
}));

/** フォーカスを得て、外す。外したときの後片付けまで実行する */
function focusThenBlur(): void {
  const cleanup = focusEffect?.();
  if (typeof cleanup === "function") cleanup();
}

describe("usePausePlayerOnBlur", () => {
  let appStateListener: ((state: AppStateStatus) => void) | null;
  let removeAppStateListener: jest.Mock;

  beforeEach(() => {
    focusEffect = null;
    appStateListener = null;
    removeAppStateListener = jest.fn(() => {
      appStateListener = null;
    });
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
      appStateListener = listener as (state: AppStateStatus) => void;
      return { remove: removeAppStateListener } as ReturnType<typeof AppState.addEventListener>;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("フォーカスが外れたら一時停止を送り、戻っても再生は送らない", () => {
    const sendToPlayer = jest.fn();
    renderHook(() => usePausePlayerOnBlur(sendToPlayer, () => true));

    focusThenBlur();
    expect(sendToPlayer).toHaveBeenCalledTimes(1);
    expect(sendToPlayer).toHaveBeenLastCalledWith({ action: "pause" });

    focusEffect?.();
    expect(sendToPlayer).toHaveBeenCalledTimes(1);
    expect(sendToPlayer).not.toHaveBeenCalledWith({ action: "play" });
  });

  it("動画を読み込む前にフォーカスが外れても何も送らず、エラーにならない", () => {
    const sendToPlayer = jest.fn();
    renderHook(() => usePausePlayerOnBlur(sendToPlayer, () => false));

    expect(() => focusThenBlur()).not.toThrow();
    expect(sendToPlayer).not.toHaveBeenCalled();
  });

  it("動画の有無はフォーカスが外れた時点の値で判定する", () => {
    const sendToPlayer = jest.fn();
    let hasVideo = false;
    renderHook(() => usePausePlayerOnBlur(sendToPlayer, () => hasVideo));

    const cleanup = focusEffect?.();
    hasVideo = true;
    if (typeof cleanup === "function") cleanup();
    expect(sendToPlayer).toHaveBeenCalledWith({ action: "pause" });
  });

  describe("プレイヤーが見えていないかの判定", () => {
    beforeEach(() => {
      setAppState("active");
    });

    it("フォーカス前は見えていない、フォーカス中で前面なら見えている、外れたら見えていない", () => {
      const { result } = renderHook(() => usePausePlayerOnBlur(jest.fn(), () => true));
      expect(result.current()).toBe(true);

      const cleanup = focusEffect?.();
      expect(result.current()).toBe(false);

      if (typeof cleanup === "function") cleanup();
      expect(result.current()).toBe(true);
    });

    it.each(["background", "inactive"] as const)(
      "フォーカス中でもアプリが %s なら見えていない",
      (state) => {
        const { result } = renderHook(() => usePausePlayerOnBlur(jest.fn(), () => true));
        focusEffect?.();

        setAppState(state);

        expect(result.current()).toBe(true);
      },
    );
  });

  describe("アプリを裏に回したとき", () => {
    it("background に変わると一時停止を1回送り、active に戻っても再生は送らない", () => {
      const sendToPlayer = jest.fn();
      renderHook(() => usePausePlayerOnBlur(sendToPlayer, () => true));
      focusEffect?.();

      act(() => appStateListener?.("background"));
      expect(sendToPlayer).toHaveBeenCalledTimes(1);
      expect(sendToPlayer).toHaveBeenLastCalledWith({ action: "pause" });

      act(() => appStateListener?.("active"));
      expect(sendToPlayer).toHaveBeenCalledTimes(1);
      expect(sendToPlayer).not.toHaveBeenCalledWith({ action: "play" });
    });

    it("動画を読み込む前なら background に変わっても何も送らない", () => {
      const sendToPlayer = jest.fn();
      renderHook(() => usePausePlayerOnBlur(sendToPlayer, () => false));
      focusEffect?.();

      act(() => appStateListener?.("background"));
      expect(sendToPlayer).not.toHaveBeenCalled();
    });

    it("iOS の inactive（コントロールセンター・着信バナー）では送らない", () => {
      const sendToPlayer = jest.fn();
      renderHook(() => usePausePlayerOnBlur(sendToPlayer, () => true));
      focusEffect?.();

      act(() => appStateListener?.("inactive"));
      expect(sendToPlayer).not.toHaveBeenCalled();
    });

    it("動画の有無は background に変わった時点の値で判定する", () => {
      const sendToPlayer = jest.fn();
      let hasVideo = false;
      renderHook(() => usePausePlayerOnBlur(sendToPlayer, () => hasVideo));
      focusEffect?.();

      hasVideo = true;
      act(() => appStateListener?.("background"));
      expect(sendToPlayer).toHaveBeenCalledWith({ action: "pause" });
    });

    it("フォーカスが外れたら購読をやめ、別タブ表示中に裏へ回っても二重に送らない", () => {
      const sendToPlayer = jest.fn();
      renderHook(() => usePausePlayerOnBlur(sendToPlayer, () => true));

      focusThenBlur();
      expect(sendToPlayer).toHaveBeenCalledTimes(1);
      expect(removeAppStateListener).toHaveBeenCalledTimes(1);

      act(() => appStateListener?.("background"));
      expect(sendToPlayer).toHaveBeenCalledTimes(1);
    });
  });
});
