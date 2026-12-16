import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { DeviceEventEmitter, StyleSheet } from "react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { createTestQueryClient } from "@/shared/testing/createTestQueryClient";
import { usePracticeStore } from "@/stores/practice";
import { PracticeScreen } from "../PracticeScreen";

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 667, scale: 2, fontScale: 1 }),
}));
jest.mock("@/features/practice/components/MetronomeEngine", () => ({ MetronomeEngine: () => null }));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 20, bottom: 34, left: 0, right: 0 }),
}));
jest.mock("@/shared/components/molecules/ScreenFrame", () => ({
  ScreenFrame: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: () => {} }));
jest.mock("@/shared/hooks/useKeepAwakeWhileFocused", () => ({ useKeepAwakeWhileFocused: () => {} }));
jest.mock("@/features/reminder/hooks/useReminderPermissionPrompt", () => ({
  useReminderPermissionPrompt: () => jest.fn(async () => {}),
}));
jest.mock("@/features/practice/components/VideoPlayerCard", () => ({ VideoPlayerCard: () => null }));
jest.mock("@/features/practice/components/PracticeControlPanel", () => ({ PracticeControlPanel: () => null }));

const initialState = usePracticeStore.getState();

beforeEach(() => {
  usePracticeStore.setState(initialState, true);
});

async function emitKeyboard(name: string, height: number) {
  await act(async () => {
    DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: 667 - height, width: 375, height } });
  });
}

describe("キーボードの確定キーで動画を開いた後のシート", () => {
  it.each([
    ["キーボードが閉じ始めてから動画が開く", ["keyboardWillHide", "submit", "keyboardDidHide"]],
    ["動画が開いてからキーボードが閉じ始める", ["submit", "keyboardWillHide", "keyboardDidHide"]],
  ])("%s順でも、「メニューと道具」は低いままにならない", async (_order, steps) => {
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <PracticeScreen />
      </QueryClientProvider>,
    );
    await act(async () => {});
    fireEvent.press(screen.getByRole("button", { name: "動画を追加" }));
    await emitKeyboard("keyboardWillShow", 260);
    await emitKeyboard("keyboardDidShow", 260);
    fireEvent.changeText(screen.getByLabelText("YouTube URL入力"), "https://youtu.be/dQw4w9WgXcQ");

    for (const step of steps) {
      if (step === "submit") {
        await act(async () => {
          fireEvent(screen.getByLabelText("YouTube URL入力"), "submitEditing");
        });
      } else {
        await emitKeyboard(step, 0);
      }
    }
    expect(usePracticeStore.getState().loadedVideoId).toBe("dQw4w9WgXcQ");
    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "メニューを開く" }));
    });

    expect(screen.getByTestId("bottom-sheet-title")).toHaveTextContent("メニューと道具");
    const sheet = StyleSheet.flatten(screen.getByTestId("bottom-sheet").props.style);
    expect(sheet.maxHeight).toBeCloseTo(667 * 0.9);
    expect(sheet.paddingBottom).toBe(34 + 16);
  });
});
