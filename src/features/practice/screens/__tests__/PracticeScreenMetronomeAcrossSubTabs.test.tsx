import { act, render } from "@testing-library/react-native";
import { AudioContext } from "react-native-audio-api";
import { usePracticeStore } from "@/stores/practice";
import { PracticeScreen } from "../PracticeScreen";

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
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useRouter: () => ({ push: jest.fn() }),
    // 描画中はフォーカスあり、アンマウントでフォーカスが外れたものとして扱う
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: "light" },
}));
jest.mock("react-native-audio-api", () => ({
  AudioManager: { setAudioSessionOptions: jest.fn() },
  AudioContext: jest.fn().mockImplementation(() => ({
    currentTime: 0,
    resume: jest.fn(async () => {}),
    suspend: jest.fn(async () => {}),
    close: jest.fn(async () => {}),
  })),
}));
jest.mock("@/features/practice/lib/metronomeClick", () => ({ scheduleClick: jest.fn() }));
jest.mock("@/features/practice/components/PracticeTab", () => ({ PracticeTab: () => null }));
jest.mock("@/features/practice/components/PresetsTab", () => ({ PresetsTab: () => null }));
jest.mock("@/features/practice/components/FavoritesTab", () => ({ FavoritesTab: () => null }));
jest.mock("@/features/practice/components/AddVideoSheet", () => ({ AddVideoSheet: () => null }));

const AudioContextMock = AudioContext as unknown as jest.Mock;
const initialState = usePracticeStore.getState();

beforeEach(() => {
  jest.useFakeTimers();
  AudioContextMock.mockClear();
  usePracticeStore.setState(initialState, true);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("練習画面のサブタブを切り替えたときのメトロノーム", () => {
  it.each(["favorites", "presets"] as const)("%sへ移って今日へ戻っても鳴らし続け、音声エンジンを作り直さない", (subTab) => {
    render(<PracticeScreen />);
    act(() => usePracticeStore.getState().setMetronomeEnabled(true));

    act(() => usePracticeStore.getState().setPracticeSubTab(subTab));
    act(() => usePracticeStore.getState().setPracticeSubTab("practice"));

    expect(usePracticeStore.getState().metronomeEnabled).toBe(true);
    expect(AudioContextMock).toHaveBeenCalledTimes(1);
    const ctx = AudioContextMock.mock.results[0].value;
    expect(ctx.close).not.toHaveBeenCalled();
  });

  it("練習画面から離れたらOFFにして音声エンジンを閉じる", () => {
    const { unmount } = render(<PracticeScreen />);
    act(() => usePracticeStore.getState().setMetronomeEnabled(true));

    unmount();

    expect(usePracticeStore.getState().metronomeEnabled).toBe(false);
    expect(AudioContextMock.mock.results[0].value.close).toHaveBeenCalledTimes(1);
  });
});
