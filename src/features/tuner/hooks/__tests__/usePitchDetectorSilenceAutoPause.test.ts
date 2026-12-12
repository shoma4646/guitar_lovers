import { act, renderHook, waitFor } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { deactivateKeepAwake } from "expo-keep-awake";
import { useKeepAwakeWhileFocused } from "@/shared/hooks/useKeepAwakeWhileFocused";
import { shouldKeepAwakeWhileTuning, TUNER_KEEP_AWAKE_TAG } from "@/features/tuner/lib/keepAwake";
import { SILENCE_AUTO_PAUSE_MS } from "@/features/tuner/lib/silenceAutoPause";
import { usePitchDetector } from "../usePitchDetector";

let mockFocused = true;
const mockFocusListeners = new Set<(focused: boolean) => void>();
jest.mock("expo-router", () => {
  const { useEffect, useState } = jest.requireActual("react");
  return {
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

jest.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: jest.fn(async () => {}),
  deactivateKeepAwake: jest.fn(async () => {}),
}));

let mockPitch: [number, number] = [0, 0];
jest.mock("pitchy", () => ({
  PitchDetector: {
    forFloat32Array: jest.fn(() => ({ minVolumeAbsolute: 0, findPitch: () => mockPitch })),
  },
}));

type AudioReadyCallback = (event: { buffer: { getChannelData: () => Float32Array; sampleRate: number } }) => void;
const recorders: MockRecorder[] = [];

class MockRecorder {
  recording = false;
  audioReady: AudioReadyCallback | null = null;
  stop = jest.fn(async () => {
    this.recording = false;
  });
  constructor() {
    recorders.push(this);
  }
  onError() {}
  onAudioReady(_options: unknown, callback: AudioReadyCallback) {
    this.audioReady = callback;
  }
  clearOnAudioReady() {
    this.audioReady = null;
  }
  clearOnError() {}
  isRecording() {
    return this.recording;
  }
  async start() {
    this.recording = true;
    return { status: "success" as const };
  }
}

jest.mock("@/shared/services/storage", () => ({
  getMicPermissionRequestedAt: jest.fn(async () => null),
  markMicPermissionRequested: jest.fn(async () => {}),
  clearMicPermissionRequested: jest.fn(async () => {}),
}));

jest.mock("react-native-audio-api", () => ({
  AudioManager: {
    requestRecordingPermissions: jest.fn(async () => "Granted"),
    checkRecordingPermissions: jest.fn(async () => "Granted"),
    setAudioSessionOptions: jest.fn(),
  },
  AudioRecorder: jest.fn().mockImplementation(() => new MockRecorder()),
}));

const START = 1_000_000;
let now = START;
let appStateListener: ((state: AppStateStatus) => void) | null = null;

/** チューナー画面と同じく、検出の状態で画面ロックの抑止を切り替える */
function useTunerDetector() {
  const detector = usePitchDetector();
  useKeepAwakeWhileFocused(shouldKeepAwakeWhileTuning(detector.status), TUNER_KEEP_AWAKE_TAG);
  return detector;
}

async function renderListening() {
  const hook = renderHook(() => useTunerDetector());
  await waitFor(() => expect(hook.result.current.status).toBe("listening"));
  return hook;
}

/** atMs の時刻に1フレーム届ける。silent なら無音（検出なし）、そうでなければ A2 を拾う */
async function frameAt(atMs: number, silent: boolean) {
  now = START + atMs;
  mockPitch = silent ? [0, 0] : [110, 0.99];
  await act(async () => {
    recorders[recorders.length - 1].audioReady?.({
      buffer: { getChannelData: () => new Float32Array(4096), sampleRate: 44100 },
    });
  });
}

async function setFocused(focused: boolean) {
  mockFocused = focused;
  await act(async () => {
    mockFocusListeners.forEach((listener) => listener(focused));
  });
}

let dateSpy: jest.SpyInstance;
let appStateSpy: jest.SpyInstance;

beforeEach(() => {
  now = START;
  mockFocused = true;
  recorders.length = 0;
  appStateListener = null;
  jest.mocked(deactivateKeepAwake).mockClear();
  dateSpy = jest.spyOn(Date, "now").mockImplementation(() => now);
  appStateSpy = jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    appStateListener = listener as (state: AppStateStatus) => void;
    return { remove: jest.fn() } as ReturnType<typeof AppState.addEventListener>;
  });
});

afterEach(() => {
  dateSpy.mockRestore();
  appStateSpy.mockRestore();
});

describe("usePitchDetector の無音による自動一時停止", () => {
  it("無音が3分続くと録音を止め、listening でなくなり、画面ロックの抑止も外す", async () => {
    const hook = await renderListening();

    await frameAt(SILENCE_AUTO_PAUSE_MS - 1, true);
    expect(recorders[0].stop).not.toHaveBeenCalled();
    expect(hook.result.current.status).toBe("listening");

    await frameAt(SILENCE_AUTO_PAUSE_MS, true);
    await waitFor(() => expect(hook.result.current.status).toBe("idle"));
    expect(recorders[0].stop).toHaveBeenCalledTimes(1);
    expect(hook.result.current).toMatchObject({ pausedByUser: true, pausedForSilence: true });
    expect(deactivateKeepAwake).toHaveBeenCalledWith(TUNER_KEEP_AWAKE_TAG);
  });

  it("3分経つ前に一度でも音を拾えば、そこから数え直す", async () => {
    const hook = await renderListening();

    await frameAt(119_998, false);
    // 平滑化は外れが3回続くまで直前の値を保つため、最後に音を拾ったのは 120_000 になる
    for (const atMs of [119_999, 120_000, 120_001]) await frameAt(atMs, true);
    await frameAt(120_000 + SILENCE_AUTO_PAUSE_MS - 1, true);
    expect(recorders[0].stop).not.toHaveBeenCalled();
    expect(hook.result.current.status).toBe("listening");

    await frameAt(120_000 + SILENCE_AUTO_PAUSE_MS, true);
    await waitFor(() => expect(hook.result.current.status).toBe("idle"));
    expect(hook.result.current.pausedForSilence).toBe(true);
  });

  it("自動停止後は、前面に戻っても・タブに戻っても勝手に再開しない", async () => {
    const hook = await renderListening();
    await frameAt(SILENCE_AUTO_PAUSE_MS, true);
    await waitFor(() => expect(hook.result.current.status).toBe("idle"));

    await act(async () => {
      appStateListener?.("background");
    });
    await act(async () => {
      appStateListener?.("active");
    });
    await setFocused(false);
    await setFocused(true);

    expect(recorders).toHaveLength(1);
    expect(hook.result.current).toMatchObject({ status: "idle", pausedByUser: true, pausedForSilence: true });
  });

  it("resume で手動の一時停止と同じく再開でき、再開後はまた3分数え直す", async () => {
    const hook = await renderListening();
    await frameAt(SILENCE_AUTO_PAUSE_MS, true);
    await waitFor(() => expect(hook.result.current.status).toBe("idle"));

    await act(async () => {
      hook.result.current.resume();
    });
    await waitFor(() => expect(hook.result.current.status).toBe("listening"));
    expect(recorders).toHaveLength(2);
    expect(hook.result.current).toMatchObject({ pausedByUser: false, pausedForSilence: false });

    await frameAt(2 * SILENCE_AUTO_PAUSE_MS - 1, true);
    expect(recorders[1].stop).not.toHaveBeenCalled();
  });

  it("手動の一時停止は無音による停止として扱わない", async () => {
    const hook = await renderListening();

    await act(async () => {
      hook.result.current.pause();
    });
    await waitFor(() => expect(hook.result.current.status).toBe("idle"));
    expect(hook.result.current).toMatchObject({ pausedByUser: true, pausedForSilence: false });
  });
});
