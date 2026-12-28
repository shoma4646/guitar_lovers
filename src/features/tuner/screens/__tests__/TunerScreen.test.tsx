import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo, AppState, Linking, StyleSheet, type AppStateStatus } from "react-native";
import { semantic } from "@/shared/theme/semantic";
import { NUMERIC_MAX_FONT_SIZE_MULTIPLIER } from "@/shared/constants/layout";
import { MIN_TOUCH_TARGET, minTouchTargetSize } from "@/shared/testing/touchTarget";
import type { PitchDetectorState } from "@/features/tuner/hooks/usePitchDetector";
import { TunerScreen } from "../TunerScreen";

jest.mock(
  "react-native-safe-area-context",
  () =>
    jest.requireActual<{ default: object }>("react-native-safe-area-context/jest/mock").default,
);
jest.mock("@/shared/components/molecules/ScreenFrame", () => ({
  ScreenFrame: ({ children }: { children: React.ReactNode }) => children,
}));
let mockFocused = true;
const mockFocusListeners = new Set<(focused: boolean) => void>();
jest.mock("expo-router", () => {
  const { useEffect, useState } = jest.requireActual("react");
  return {
    useRouter: () => ({ push: jest.fn() }),
    // フォーカス状態をテストから切り替えられるuseFocusEffectの代用
    useFocusEffect: (effect: () => void | (() => void)) => {
      const [focused, setFocused] = useState(mockFocused);
      useEffect(() => {
        mockFocusListeners.add(setFocused);
        return () => {
          mockFocusListeners.delete(setFocused);
        };
      }, []);
      useEffect(() => (focused ? effect() : undefined), [focused, effect]);
    },
  };
});
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => ({
  useKeepAwakeWhileFocused: () => {},
}));

let mockDetector: PitchDetectorState;
jest.mock("@/features/tuner/hooks/usePitchDetector", () => ({
  usePitchDetector: () => mockDetector,
}));
jest.mock("@/features/tuner/api/useTunerSettings", () => {
  const loaded = { data: { preset: "standard" }, isPending: false };
  return { useTunerSettings: () => loaded };
});
jest.mock("@/features/tuner/api/useSaveTunerSettings", () => {
  const save = { mutate: jest.fn() };
  return { useSaveTunerSettings: () => save };
});

function detector(hz: number | null): PitchDetectorState {
  return {
    status: "listening",
    hz,
    inputLevelDb: -30,
    pausedByUser: false,
    pausedForSilence: false,
    pause: jest.fn(),
    resume: jest.fn(),
    requestPermission: jest.fn(),
  };
}

function noteStyle() {
  return StyleSheet.flatten(screen.getByTestId("tuner-note").props.style);
}

describe("TunerScreen の音名表示", () => {
  it("未検出のときは大きな「--」を出さず、小さな記号と読み上げ用の説明を出す", () => {
    mockDetector = detector(null);
    render(<TunerScreen />);

    expect(screen.queryByText("--")).toBeNull();
    expect(screen.getByTestId("tuner-note").props.accessibilityLabel).toBe("音を検出していません");
    expect(noteStyle().fontSize).toBeLessThan(88);
    expect(noteStyle().color).toBe(semantic.tunerIdle);
  });

  it("合っているときは in-tune 色、ずれているときは off 色で音名を描く", () => {
    mockDetector = detector(110);
    const { rerender } = render(<TunerScreen />);
    expect(screen.getByTestId("tuner-note").props.children).toBe("A2");
    expect(noteStyle().color).toBe(semantic.tunerInTune);

    mockDetector = detector(113);
    rerender(<TunerScreen />);
    expect(noteStyle().color).toBe(semantic.tunerOff);
  });

  it("どの弦にも近くない音は、針と同じく未検出（idle）色で描く", () => {
    mockDetector = detector(1000);
    render(<TunerScreen />);
    expect(screen.getByText("近い弦が見つかりません")).toBeTruthy();
    expect(noteStyle().fontSize).toBe(88);
    expect(noteStyle().color).toBe(semantic.tunerIdle);
  });
});

describe("TunerScreen の見出し", () => {
  it("画面タイトルは読み上げで見出しとして扱われる", () => {
    mockDetector = detector(null);
    render(<TunerScreen />);

    expect(screen.getByRole("header", { name: "チューナー" })).toBeTruthy();
  });
});

describe("TunerScreen の文字サイズ拡大", () => {
  it.each(["チューナー", "マイク入力中"])("ヘッダーの「%s」は1行に収め、拡大に上限を付ける", (label) => {
    mockDetector = detector(null);
    render(<TunerScreen />);

    const { numberOfLines, maxFontSizeMultiplier } = screen.getByText(label).props;
    expect({ numberOfLines, maxFontSizeMultiplier }).toEqual({ numberOfLines: 1, maxFontSizeMultiplier: 1.3 });
  });

  it("検出した音名は文字サイズの拡大に上限を付ける", () => {
    mockDetector = detector(110);
    render(<TunerScreen />);
    expect(screen.getByTestId("tuner-note").props.maxFontSizeMultiplier).toBe(NUMERIC_MAX_FONT_SIZE_MULTIPLIER);
  });
});

describe("TunerScreen の、操作していないのに止まったときの読み上げ", () => {
  let announceSpy: jest.SpyInstance;

  beforeEach(() => {
    announceSpy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
    announceSpy.mockClear();
  });

  afterEach(() => {
    announceSpy.mockRestore();
  });

  const silenced = { status: "idle", pausedByUser: true, pausedForSilence: true } as const;

  it.each([
    ["無音での自動停止", silenced, "しばらく音が無いので一時停止しました"],
    ["開始の失敗", { status: "error" }, "マイクを開始できませんでした"],
    ["未許可", { status: "needsPermission" }, "マイクの許可が必要です"],
    ["拒否", { status: "denied" }, "マイクの利用が許可されていません"],
    ["設定からしか許可できない拒否", { status: "blocked" }, "マイクの利用が許可されていません"],
  ] as const)("%sは、バッジの文言を1回だけ読み上げ、二重に読まれる指定は付けない", (_name, state, text) => {
    mockDetector = detector(null);
    const { rerender } = render(<TunerScreen />);
    expect(announceSpy).not.toHaveBeenCalled();

    mockDetector = { ...detector(null), ...state };
    rerender(<TunerScreen />);
    rerender(<TunerScreen />);

    expect(announceSpy.mock.calls).toEqual([[text]]);
    expect(screen.getByText(text).props.accessibilityLiveRegion).toBeUndefined();
  });

  it("自分で一時停止したとき、判定中、待機中に戻ったときは読み上げない", () => {
    mockDetector = { ...detector(null), ...silenced };
    const { rerender } = render(<TunerScreen />);
    announceSpy.mockClear();

    for (const next of [
      detector(null),
      detector(113),
      detector(null),
      { ...detector(null), status: "idle" as const, pausedByUser: true },
    ]) {
      mockDetector = next;
      rerender(<TunerScreen />);
    }

    expect(announceSpy).not.toHaveBeenCalled();
  });
});

describe("TunerScreen の一時停止・エラーからの再開", () => {
  it("一時停止中は「再開する」ボタンを出し、押すと resume を呼ぶ", () => {
    mockDetector = { ...detector(null), status: "idle", pausedByUser: true };
    render(<TunerScreen />);

    fireEvent.press(screen.getByRole("button", { name: "再開する" }));

    expect(mockDetector.resume).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "もう一度試す" })).toBeNull();
  });

  it("無音で自動停止したときは、その理由をバッジに出し、「再開する」で resume を呼ぶ", () => {
    mockDetector = { ...detector(null), status: "idle", pausedByUser: true, pausedForSilence: true };
    render(<TunerScreen />);

    expect(screen.getByText("しばらく音が無いので一時停止しました")).toBeTruthy();
    expect(screen.getByRole("button", { name: "一時停止中" })).toBeTruthy();

    fireEvent.press(screen.getByRole("button", { name: "再開する" }));
    expect(mockDetector.resume).toHaveBeenCalledTimes(1);
  });

  it("手動で一時停止したときは「一時停止中です」のまま", () => {
    mockDetector = { ...detector(null), status: "idle", pausedByUser: true };
    render(<TunerScreen />);

    expect(screen.getByText("一時停止中です")).toBeTruthy();
    expect(screen.queryByText("しばらく音が無いので一時停止しました")).toBeNull();
  });

  it("マイクエラーのときは「もう一度試す」ボタンを出し、押すと resume を呼ぶ", () => {
    mockDetector = { ...detector(null), status: "error" };
    render(<TunerScreen />);

    fireEvent.press(screen.getByRole("button", { name: "もう一度試す" }));

    expect(mockDetector.resume).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "再開する" })).toBeNull();
  });

  it.each(["listening", "requesting", "denied"] as const)(
    "%s のときはどちらのボタンも出さない",
    (status) => {
      mockDetector = { ...detector(110), status };
      render(<TunerScreen />);

      expect(screen.queryByRole("button", { name: "再開する" })).toBeNull();
      expect(screen.queryByRole("button", { name: "もう一度試す" })).toBeNull();
    },
  );

  it.each([
    [{ status: "listening", pausedByUser: false }, "マイク入力中", "タップで一時停止"],
    [{ status: "idle", pausedByUser: true }, "一時停止中", "タップで再開"],
    [{ status: "error", pausedByUser: false }, "マイクエラー", "タップで再試行"],
  ] as const)("マイク状態チップは %o のとき「%s」に「%s」のヒントを付ける", (state, label, hint) => {
    mockDetector = { ...detector(null), ...state };
    render(<TunerScreen />);

    expect(screen.getByRole("button", { name: label }).props.accessibilityHint).toBe(hint);
  });
});

describe("TunerScreen の弦のマス", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  /** 半音下げに切り替え、6弦（Eb2）を合わせた音を0.5秒聞かせてチューニング済みにする */
  function tuneLowEbString() {
    mockDetector = detector(null);
    const { rerender } = render(<TunerScreen />);
    fireEvent.press(screen.getByText("半音下げ"));
    mockDetector = detector(77.78);
    rerender(<TunerScreen />);
    act(() => {
      jest.advanceTimersByTime(500);
    });
    return screen.getByLabelText("6弦 Eb2 チューニング完了");
  }

  it("チューニング済みの✓は音名と同じ行に並べず、マスの角に重ねて置く", () => {
    const cell = tuneLowEbString();

    const check = within(cell).getByTestId("string-tuned-check");
    expect(StyleSheet.flatten(check.props.style).position).toBe("absolute");
    expect(check.parent?.parent).toBe(cell);
  });

  it("音名と弦番号は1行に収め、文字サイズの拡大に上限を付ける", () => {
    const cell = tuneLowEbString();

    for (const text of [within(cell).getByText("Eb2"), within(cell).getByText("6弦")]) {
      expect(text.props.numberOfLines).toBe(1);
      expect(text.props.maxFontSizeMultiplier).toBe(NUMERIC_MAX_FONT_SIZE_MULTIPLIER);
    }
  });

  it("チューニング前のマスには✓を出さない", () => {
    mockDetector = detector(null);
    render(<TunerScreen />);

    expect(screen.queryByTestId("string-tuned-check")).toBeNull();
  });
});

describe("TunerScreen の✓は「今合っている」弦だけに付ける", () => {
  /** スタンダードの6弦〜1弦にちょうど合う周波数 */
  const STANDARD_IN_TUNE_HZ = [82.41, 110, 146.83, 196, 246.94, 329.63];
  /** A2（5弦）より約-16 cents低い周波数 */
  const FLAT_5 = 109;
  const IN_5 = 110;

  let appStateListeners: Set<(state: AppStateStatus) => void>;

  beforeEach(() => {
    jest.useFakeTimers();
    mockFocused = true;
    mockFocusListeners.clear();
    appStateListeners = new Set();
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
      const typed = listener as (state: AppStateStatus) => void;
      appStateListeners.add(typed);
      return { remove: () => appStateListeners.delete(typed) } as ReturnType<typeof AppState.addEventListener>;
    });
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function advance(ms: number) {
    act(() => {
      jest.advanceTimersByTime(ms);
    });
  }

  function setFocused(focused: boolean) {
    mockFocused = focused;
    act(() => {
      for (const listener of mockFocusListeners) listener(focused);
    });
  }

  function emitAppState(state: AppStateStatus) {
    act(() => {
      for (const listener of appStateListeners) listener(state);
    });
  }

  function hear(rerender: (ui: React.ReactElement) => void, hz: number | null) {
    mockDetector = detector(hz);
    rerender(<TunerScreen />);
  }

  /** 6本すべてを0.5秒ずつ合わせてから音を止める */
  function tuneAllStrings() {
    mockDetector = detector(null);
    const utils = render(<TunerScreen />);
    for (const hz of STANDARD_IN_TUNE_HZ) {
      hear(utils.rerender, hz);
      advance(500);
    }
    hear(utils.rerender, null);
    expect(screen.getAllByTestId("string-tuned-check")).toHaveLength(6);
    return utils;
  }

  it("全弦✓の状態からタブを離れて戻ると、全弦が未チューニングに戻る", () => {
    tuneAllStrings();

    setFocused(false);
    setFocused(true);

    expect(screen.queryByTestId("string-tuned-check")).toBeNull();
    expect(screen.getByLabelText("6弦 E2 未チューニング")).toBeTruthy();
    expect(screen.getByLabelText("1弦 E4 未チューニング")).toBeTruthy();
  });

  it("アプリがバックグラウンドから前面に戻ると、全弦が未チューニングに戻る", () => {
    tuneAllStrings();

    emitAppState("background");
    emitAppState("active");

    expect(screen.queryByTestId("string-tuned-check")).toBeNull();
  });

  it("コントロールセンターを開いたときのような inactive からの復帰では✓を外さない", () => {
    tuneAllStrings();

    emitAppState("inactive");
    emitAppState("active");

    expect(screen.getAllByTestId("string-tuned-check")).toHaveLength(6);
  });

  it("✓の弦で許容範囲外が1秒続くと✓が外れる", () => {
    const { rerender } = tuneAllStrings();

    hear(rerender, FLAT_5);
    advance(999);
    expect(screen.getByLabelText("5弦 A2 チューニング完了")).toBeTruthy();

    advance(1);
    expect(screen.getByLabelText("5弦 A2 未チューニング")).toBeTruthy();
    expect(screen.getAllByTestId("string-tuned-check")).toHaveLength(5);
  });

  it("0.5秒以内の揺れを繰り返しても✓は外れない", () => {
    const { rerender } = tuneAllStrings();

    for (let i = 0; i < 4; i++) {
      hear(rerender, FLAT_5);
      advance(500);
      hear(rerender, IN_5);
      advance(100);
    }

    expect(screen.getByLabelText("5弦 A2 チューニング完了")).toBeTruthy();
  });

  it("ずれた音が途切れて無音になった時間は、ずれが続いた時間に数えない", () => {
    const { rerender } = tuneAllStrings();

    hear(rerender, FLAT_5);
    advance(600);
    hear(rerender, null);
    advance(1000);
    hear(rerender, FLAT_5);
    advance(600);

    expect(screen.getByLabelText("5弦 A2 チューニング完了")).toBeTruthy();
  });

  it("✓が外れた弦は、もう一度0.5秒合わせると✓に戻る", () => {
    const { rerender } = tuneAllStrings();
    hear(rerender, FLAT_5);
    advance(1000);
    expect(screen.getByLabelText("5弦 A2 未チューニング")).toBeTruthy();

    hear(rerender, IN_5);
    advance(500);

    expect(screen.getByLabelText("5弦 A2 チューニング完了")).toBeTruthy();
  });
});

describe("TunerScreen のマイク許可の案内", () => {
  const EXPLANATION = "チューナーはマイクで弦の音を拾います。音声は端末内で処理し、保存・送信しません";

  it("未依頼のときは用途の説明と「マイクを許可」を出し、押すと1回だけ requestPermission を呼ぶ", () => {
    mockDetector = { ...detector(null), status: "needsPermission" };
    render(<TunerScreen />);

    expect(screen.getByText(EXPLANATION)).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "マイクを許可" }));

    expect(mockDetector.requestPermission).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "端末の設定を開く" })).toBeNull();
  });

  it("説明文は「端末内で処理」「保存・送信しない」をポリシー・FAQと同じ言い回しで伝える", () => {
    expect(EXPLANATION).toContain("端末内で処理");
    expect(EXPLANATION).toContain("保存・送信しません");
  });

  it("アプリから再依頼できる拒否では「もう一度許可」と「設定を開く」を出す", () => {
    mockDetector = { ...detector(null), status: "denied" };
    render(<TunerScreen />);

    expect(screen.getByText(EXPLANATION)).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "もう一度許可" }));

    expect(mockDetector.requestPermission).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "端末の設定を開く" })).toBeTruthy();
  });

  it("設定アプリからしか許可できないときは「設定を開く」だけを出す", () => {
    mockDetector = { ...detector(null), status: "blocked" };
    render(<TunerScreen />);

    expect(screen.getByText("マイクの利用が許可されていません")).toBeTruthy();
    expect(screen.getByRole("button", { name: "端末の設定を開く" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "もう一度許可" })).toBeNull();
    expect(screen.queryByRole("button", { name: "マイクを許可" })).toBeNull();
  });

  it.each(["listening", "requesting", "idle", "error"] as const)("%s のときは許可の案内を出さない", (status) => {
    mockDetector = { ...detector(null), status };
    render(<TunerScreen />);

    expect(screen.queryByText(EXPLANATION)).toBeNull();
    expect(screen.queryByRole("button", { name: "マイクを許可" })).toBeNull();
  });

  it.each([
    ["needsPermission", "マイクを許可"],
    ["denied", "もう一度許可"],
  ] as const)("%s の「%s」はタップ領域が縦横44pt以上で、文字サイズを上げても高さ内に収まる", (status, name) => {
    mockDetector = { ...detector(null), status };
    render(<TunerScreen />);

    const button = screen.getByRole("button", { name });
    const buttonStyle = StyleSheet.flatten(button.props.style);
    const label = screen.getByText(name);
    const fontSize = StyleSheet.flatten(label.props.style).fontSize;
    expect(minTouchTargetSize(button).height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    // 幅は文字数で決まるため、1文字分と左右の余白だけで下限を見積もる
    expect(buttonStyle.paddingHorizontal * 2 + fontSize).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(fontSize * label.props.maxFontSizeMultiplier).toBeLessThan(buttonStyle.height);
  });

  it("幅が狭く文字サイズが大きくても説明文が切れないよう、行数と高さを固定しない", () => {
    mockDetector = { ...detector(null), status: "needsPermission" };
    render(<TunerScreen />);

    const text = screen.getByText(EXPLANATION);
    expect(text.props.numberOfLines).toBeUndefined();
    expect(StyleSheet.flatten(text.props.style).height).toBeUndefined();
    expect(StyleSheet.flatten(text.parent?.parent?.props.style).height).toBeUndefined();
  });
});

describe("TunerScreen の文字だけのボタンのタップ領域", () => {
  it.each([
    [{ status: "denied", pausedByUser: false }, "端末の設定を開く", "設定を開く"],
    [{ status: "blocked", pausedByUser: false }, "端末の設定を開く", "設定を開く"],
    [{ status: "idle", pausedByUser: true }, "再開する", "再開する"],
    [{ status: "error", pausedByUser: false }, "もう一度試す", "もう一度試す"],
  ] as const)("%o のときの「%s」は本体＋hitSlopで縦横44pt以上、文字は13ptの太字のまま", (state, name, text) => {
    mockDetector = { ...detector(null), ...state };
    render(<TunerScreen />);

    const size = minTouchTargetSize(screen.getByRole("button", { name }));
    expect(size.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(size.width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(StyleSheet.flatten(screen.getByText(text).props.style)).toMatchObject({ fontSize: 13, fontWeight: "700" });
  });

  it("拒否時の「設定を開く」で端末の設定を開く", () => {
    const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue();
    mockDetector = { ...detector(null), status: "denied" };
    render(<TunerScreen />);

    fireEvent.press(screen.getByRole("button", { name: "端末の設定を開く" }));

    expect(openSettings).toHaveBeenCalledTimes(1);
    openSettings.mockRestore();
  });
});
