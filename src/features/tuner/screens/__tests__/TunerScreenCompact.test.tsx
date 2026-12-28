import { render, screen } from "@testing-library/react-native";
import { StyleSheet, type TextStyle, type ViewStyle } from "react-native";
import type { PitchDetectorState } from "@/features/tuner/hooks/usePitchDetector";
import { TunerScreen } from "../TunerScreen";

const mockWindow = { width: 360, height: 568, scale: 3, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock("react-native-safe-area-context", () => {
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: () => {} }));
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => ({ useKeepAwakeWhileFocused: () => {} }));
jest.mock("@/features/tuner/hooks/usePitchDetector", () => ({
  usePitchDetector: (): PitchDetectorState => ({
    status: "listening",
    hz: 110,
    inputLevelDb: -30,
    pausedByUser: false,
    pausedForSilence: false,
    pause: jest.fn(),
    resume: jest.fn(),
    requestPermission: jest.fn(),
  }),
}));
jest.mock("@/features/tuner/api/useTunerSettings", () => ({
  useTunerSettings: () => ({ data: { preset: "standard" }, isPending: false }),
}));
jest.mock("@/features/tuner/api/useSaveTunerSettings", () => ({
  useSaveTunerSettings: () => ({ mutate: jest.fn() }),
}));

function styleOf(testID: string): ViewStyle & TextStyle {
  return StyleSheet.flatten(screen.getByTestId(testID).props.style);
}

function renderAt(width: number, height: number, fontScale = 1) {
  Object.assign(mockWindow, { width, height, fontScale });
  render(<TunerScreen />);
  return {
    meterHeight: styleOf("needle-meter").height,
    noteSize: styleOf("tuner-note").fontSize,
    noteDirection: styleOf("tuner-note-area").flexDirection,
  };
}

describe("TunerScreen の低い画面での詰めた表示", () => {
  it.each([
    [360, 568],
    [375, 647],
  ])("幅%s・高さ%sでは、メーターと音名を小さくしてセント値を横に並べる", (width, height) => {
    expect(renderAt(width, height)).toEqual({ meterHeight: 100, noteSize: 56, noteDirection: "row" });
  });

  it("小さくするときは音名とセント値の幅の割合を固定し、セント値を1行に収める", () => {
    renderAt(360, 568, 2);

    const cents = screen.getByTestId("tuner-cents");
    expect(cents.props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
    expect(StyleSheet.flatten(cents.props.style)).toMatchObject({ flex: 3, marginTop: 0 });
    expect(styleOf("tuner-note-area").flexWrap).toBeUndefined();
  });

  it("幅393・高さ852では今までの大きさのまま", () => {
    expect(renderAt(393, 852)).toEqual({ meterHeight: 140, noteSize: 88, noteDirection: undefined });
  });

  it("画面が広ければ、文字サイズを大きくしていても小さくしない", () => {
    expect(renderAt(393, 852, 2)).toEqual({ meterHeight: 140, noteSize: 88, noteDirection: undefined });
  });
});
