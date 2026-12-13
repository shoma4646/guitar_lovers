import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { usePracticeStore } from "@/stores/practice";
import { PracticeScreen } from "../PracticeScreen";

jest.mock("@/features/practice/components/MetronomeEngine", () => ({ MetronomeEngine: () => null }));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));
jest.mock("@/shared/components/molecules/ScreenFrame", () => ({
  ScreenFrame: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/features/practice/components/PracticeTab", () => ({ PracticeTab: () => null }));
jest.mock("@/features/practice/components/PresetsTab", () => ({ PresetsTab: () => null }));
jest.mock("@/features/practice/components/FavoritesTab", () => ({ FavoritesTab: () => null }));
jest.mock("@/features/practice/components/AddVideoSheet", () => ({ AddVideoSheet: () => null }));

const NOW = new Date("2026-03-10T08:00:00Z").getTime();
const initialState = usePracticeStore.getState();

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  usePracticeStore.setState(initialState, true);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("PracticeScreen の練習タイマー計測中の表示（動画を開く前）", () => {
  it("タイマーが止まっていれば表示しない", () => {
    usePracticeStore.setState({ elapsedMs: 600_000, practiceStartTime: null });
    render(<PracticeScreen />);

    expect(screen.queryByTestId("practice-timer-indicator")).toBeNull();
  });

  it("計測中は開いた直後から経過時間を出し、計測中だと読み上げで分かる", () => {
    usePracticeStore.setState({ elapsedMs: 0, practiceStartTime: NOW - 12 * 60 * 1000 });
    render(<PracticeScreen />);

    expect(screen.getByText("計測中 12:00")).toBeTruthy();
    expect(screen.getByRole("button", { name: "練習タイマー計測中、12分" })).toBeTruthy();
  });

  it("前回までの計測分も足して数え、1秒ごとに進む", () => {
    usePracticeStore.setState({ elapsedMs: 60_000, practiceStartTime: NOW - 12 * 60 * 60 * 1000 });
    render(<PracticeScreen />);
    expect(screen.getByText("計測中 12:01:00")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.getByText("計測中 12:01:01")).toBeTruthy();
  });

  it("タイマーを止めると表示が消える", () => {
    usePracticeStore.setState({ elapsedMs: 0, practiceStartTime: NOW - 5000 });
    render(<PracticeScreen />);
    expect(screen.getByTestId("practice-timer-indicator")).toBeTruthy();

    act(() => {
      usePracticeStore.getState().stopPracticeTimer();
    });

    expect(screen.queryByTestId("practice-timer-indicator")).toBeNull();
  });

  it("押すとメトロノーム・タイマーのシートを開き、止める・記録する操作へ進める", () => {
    usePracticeStore.setState({
      elapsedMs: 0,
      practiceStartTime: NOW - 5000,
      practiceSubTab: "presets",
    });
    render(<PracticeScreen />);

    fireEvent.press(screen.getByTestId("practice-timer-indicator"));

    expect(usePracticeStore.getState()).toMatchObject({ toolsSheetOpen: true, practiceSubTab: "practice" });
  });

  it("ヘッダーの1行には入れず別の行に出し、文字の拡大率に上限を付けて1行に収める", () => {
    usePracticeStore.setState({ elapsedMs: 0, practiceStartTime: NOW - 12 * 60 * 60 * 1000 });
    render(<PracticeScreen />);

    const header = screen.getByTestId("practice-date-header");
    expect(within(header).queryByTestId("practice-timer-indicator")).toBeNull();
    expect(StyleSheet.flatten(header.props.style).minHeight).toBe(52);

    const label = screen.getByText("計測中 12:00:00");
    expect(label.props.maxFontSizeMultiplier).toBe(1.3);
    expect(label.props.numberOfLines).toBe(1);
  });
});
