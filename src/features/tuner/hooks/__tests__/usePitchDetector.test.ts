import { act, renderHook, waitFor } from "@testing-library/react-native";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { AudioManager } from "react-native-audio-api";
import { markMicPermissionRequested } from "@/shared/services/storage";
import { usePracticeStore } from "@/stores/practice";
import { usePitchDetector } from "../usePitchDetector";

let focusEffect: (() => void | (() => void)) | null = null;

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    focusEffect = effect;
  },
}));

// pitchy は ESM のみで配布されており jest で変換されないため、検出を使わないこのテストでは差し替える
jest.mock("pitchy", () => ({ PitchDetector: { forFloat32Array: jest.fn() } }));

const recorders: MockRecorder[] = [];

class MockRecorder {
  recording = false;
  stop = jest.fn(async () => {
    this.recording = false;
  });
  constructor() {
    recorders.push(this);
  }
  onError() {}
  onAudioReady() {}
  clearOnAudioReady() {}
  clearOnError() {}
  isRecording() {
    return this.recording;
  }
  async start() {
    this.recording = true;
    return { status: "success" as const };
  }
}

jest.mock("react-native-audio-api", () => ({
  AudioManager: {
    requestRecordingPermissions: jest.fn(async () => "Granted"),
    checkRecordingPermissions: jest.fn(async () => "Granted"),
    setAudioSessionOptions: jest.fn(),
  },
  AudioRecorder: jest.fn().mockImplementation(() => new MockRecorder()),
}));

let mockRequestedAt: string | null = null;
jest.mock("@/shared/services/storage", () => ({
  getMicPermissionRequestedAt: jest.fn(async () => mockRequestedAt),
  markMicPermissionRequested: jest.fn(async () => {
    mockRequestedAt = "2026-12-01T00:00:00.000Z";
  }),
  clearMicPermissionRequested: jest.fn(async () => {
    mockRequestedAt = null;
  }),
}));

async function renderFocused() {
  const hook = renderHook(() => usePitchDetector());
  let cleanup: void | (() => void) = undefined;
  await act(async () => {
    cleanup = focusEffect?.();
  });
  await waitFor(() => expect(hook.result.current.status).toBe("listening"));
  return { hook, blur: () => (typeof cleanup === "function" ? (cleanup as () => void)() : undefined) };
}

describe("usePitchDetector とメトロノーム", () => {
  beforeEach(() => {
    focusEffect = null;
    recorders.length = 0;
  });

  it("検出を開始するとメトロノームをOFFにする", async () => {
    usePracticeStore.getState().setMetronomeEnabled(true);
    await renderFocused();
    expect(usePracticeStore.getState().metronomeEnabled).toBe(false);
  });

  it("メトロノームOFFで開始したあと一時停止してもOFFのまま", async () => {
    usePracticeStore.getState().setMetronomeEnabled(false);
    const { hook } = await renderFocused();

    await act(async () => {
      hook.result.current.pause();
    });
    await waitFor(() => expect(hook.result.current.status).toBe("idle"));
    expect(usePracticeStore.getState().metronomeEnabled).toBe(false);
  });

  it("メトロノームONで開始したあと一時停止しても鳴り出さない", async () => {
    usePracticeStore.getState().setMetronomeEnabled(true);
    const { hook } = await renderFocused();

    await act(async () => {
      hook.result.current.pause();
    });
    await waitFor(() => expect(hook.result.current.status).toBe("idle"));
    expect(usePracticeStore.getState().metronomeEnabled).toBe(false);
  });

  it("フォーカスが外れるとマイクを解放し、idle に戻る", async () => {
    const { hook, blur } = await renderFocused();
    expect(recorders).toHaveLength(1);

    await act(async () => {
      blur();
    });
    await waitFor(() => expect(hook.result.current.status).toBe("idle"));
    expect(recorders[0].stop).toHaveBeenCalledTimes(1);
  });
});

describe("usePitchDetector がマイクを使う条件（前面・背面、フォーカス、一時停止）", () => {
  let appStateListener: ((state: AppStateStatus) => void) | null;
  let addEventListenerSpy: jest.SpyInstance;

  beforeEach(() => {
    focusEffect = null;
    recorders.length = 0;
    appStateListener = null;
    addEventListenerSpy = jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, listener) => {
        appStateListener = listener as (state: AppStateStatus) => void;
        return { remove: jest.fn() } as ReturnType<typeof AppState.addEventListener>;
      });
  });

  afterEach(() => {
    addEventListenerSpy.mockRestore();
  });

  async function changeAppState(state: AppStateStatus) {
    await act(async () => {
      appStateListener?.(state);
    });
  }

  it("録音中に背面へ回るとマイクを解放し、idle に戻る", async () => {
    const { hook } = await renderFocused();
    expect(recorders).toHaveLength(1);

    await changeAppState("background");
    await waitFor(() => expect(hook.result.current.status).toBe("idle"));
    expect(recorders[0].stop).toHaveBeenCalledTimes(1);
  });

  it("フォーカスが外れた後に背面から前面へ戻っても、マイクを開始しない", async () => {
    const { hook, blur } = await renderFocused();
    await act(async () => {
      blur();
    });
    await waitFor(() => expect(hook.result.current.status).toBe("idle"));

    await changeAppState("background");
    await changeAppState("active");

    expect(recorders).toHaveLength(1);
    expect(hook.result.current.status).toBe("idle");
  });

  it("一時停止中に背面から前面へ戻っても、マイクを開始せず一時停止のまま", async () => {
    const { hook } = await renderFocused();
    await act(async () => {
      hook.result.current.pause();
    });
    await waitFor(() => expect(hook.result.current.status).toBe("idle"));

    await changeAppState("background");
    await changeAppState("active");

    expect(recorders).toHaveLength(1);
    expect(hook.result.current.status).toBe("idle");
    expect(hook.result.current.pausedByUser).toBe(true);
  });

  it("一時停止中にタブを離れて戻っても、マイクを開始せず一時停止のまま", async () => {
    const { hook, blur } = await renderFocused();
    await act(async () => {
      hook.result.current.pause();
    });
    await act(async () => {
      blur();
    });
    await act(async () => {
      focusEffect?.();
    });

    expect(recorders).toHaveLength(1);
    expect(hook.result.current.status).toBe("idle");
    expect(hook.result.current.pausedByUser).toBe(true);
  });

  it("表示中で一時停止していなければ、前面へ戻ると再び listening になる", async () => {
    const { hook } = await renderFocused();
    await changeAppState("background");
    await waitFor(() => expect(hook.result.current.status).toBe("idle"));

    await changeAppState("active");
    await waitFor(() => expect(hook.result.current.status).toBe("listening"));
    expect(recorders).toHaveLength(2);
  });
});

describe("usePitchDetector がマイクの許可を求めるタイミング", () => {
  let appStateListener: ((state: AppStateStatus) => void) | null;
  let addEventListenerSpy: jest.SpyInstance;
  const checkPermission = jest.mocked(AudioManager.checkRecordingPermissions);
  const requestPermission = jest.mocked(AudioManager.requestRecordingPermissions);

  beforeEach(() => {
    focusEffect = null;
    recorders.length = 0;
    appStateListener = null;
    requestPermission.mockClear();
    jest.mocked(markMicPermissionRequested).mockClear();
    mockRequestedAt = null;
    addEventListenerSpy = jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, listener) => {
        appStateListener = listener as (state: AppStateStatus) => void;
        return { remove: jest.fn() } as ReturnType<typeof AppState.addEventListener>;
      });
  });

  afterEach(() => {
    addEventListenerSpy.mockRestore();
    jest.restoreAllMocks();
    checkPermission.mockResolvedValue("Granted");
    requestPermission.mockResolvedValue("Granted");
  });

  async function focus() {
    const hook = renderHook(() => usePitchDetector());
    await act(async () => {
      focusEffect?.();
    });
    return hook;
  }

  async function changeAppState(state: AppStateStatus) {
    await act(async () => {
      appStateListener?.(state);
    });
  }

  it("未決定のままタブにフォーカスしても、OSの許可ダイアログを出さず説明待ちになる", async () => {
    checkPermission.mockResolvedValue("Undetermined");
    const hook = await focus();

    await waitFor(() => expect(hook.result.current.status).toBe("needsPermission"));
    expect(requestPermission).not.toHaveBeenCalled();
    expect(recorders).toHaveLength(0);
  });

  it("requestPermission を呼ぶと1回だけ依頼し、依頼を記録してから許可されれば録音を始める", async () => {
    checkPermission.mockResolvedValue("Undetermined");
    const hook = await focus();
    await waitFor(() => expect(hook.result.current.status).toBe("needsPermission"));

    checkPermission.mockResolvedValue("Granted");
    await act(async () => {
      hook.result.current.requestPermission();
    });

    await waitFor(() => expect(hook.result.current.status).toBe("listening"));
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(markMicPermissionRequested).toHaveBeenCalledTimes(1);
    expect(recorders).toHaveLength(1);
  });

  it("依頼中にもう一度押されても、OSへの依頼は1回だけ", async () => {
    checkPermission.mockResolvedValue("Undetermined");
    const hook = await focus();
    await waitFor(() => expect(hook.result.current.status).toBe("needsPermission"));

    await act(async () => {
      hook.result.current.requestPermission();
      hook.result.current.requestPermission();
    });

    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it("依頼して断られたら録音を始めず、OSの判定に合わせた拒否状態になる", async () => {
    checkPermission.mockResolvedValue("Undetermined");
    const hook = await focus();
    await waitFor(() => expect(hook.result.current.status).toBe("needsPermission"));

    checkPermission.mockResolvedValue("Denied");
    requestPermission.mockResolvedValue("Denied");
    await act(async () => {
      hook.result.current.requestPermission();
    });

    await waitFor(() => expect(hook.result.current.status).toBe("blocked"));
    expect(recorders).toHaveLength(0);
  });

  it("断られた後にフォーカス・前面復帰があっても、OSの許可ダイアログを出さない", async () => {
    checkPermission.mockResolvedValue("Denied");
    const hook = await focus();
    await waitFor(() => expect(hook.result.current.status).toBe("blocked"));

    await act(async () => {
      focusEffect?.();
    });
    await changeAppState("background");
    await changeAppState("active");

    await waitFor(() => expect(hook.result.current.status).toBe("blocked"));
    expect(requestPermission).not.toHaveBeenCalled();
    expect(recorders).toHaveLength(0);
  });

  it("Android で許可済みを確認したら依頼記録を消し、後で許可が取り消されると説明からやり直す", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    mockRequestedAt = "2026-12-01T00:00:00.000Z";
    const hook = await focus();
    await waitFor(() => expect(hook.result.current.status).toBe("listening"));

    await changeAppState("background");
    checkPermission.mockResolvedValue("Undetermined");
    await changeAppState("active");

    await waitFor(() => expect(hook.result.current.status).toBe("needsPermission"));
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("OSへの依頼が失敗したら、準備中のまま止めずにエラーにする", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    checkPermission.mockResolvedValue("Undetermined");
    const hook = await focus();
    await waitFor(() => expect(hook.result.current.status).toBe("needsPermission"));

    requestPermission.mockRejectedValueOnce(new Error("no activity"));
    await act(async () => {
      hook.result.current.requestPermission();
    });

    await waitFor(() => expect(hook.result.current.status).toBe("error"));
    expect(recorders).toHaveLength(0);
    jest.mocked(console.error).mockRestore();
  });

  it("許可済みならフォーカスで依頼せずに録音を始める", async () => {
    const hook = await focus();

    await waitFor(() => expect(hook.result.current.status).toBe("listening"));
    expect(requestPermission).not.toHaveBeenCalled();
  });
});
