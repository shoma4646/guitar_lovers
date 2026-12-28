import { act, renderHook, waitFor } from "@testing-library/react-native";
import { usePitchDetector } from "../usePitchDetector";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});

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

/** 録音の実サンプルレート。希望した44100と違う値で届く端末を再現する */
const DEVICE_SAMPLE_RATE = 48000;
const FRAME_LENGTH = 4096;
const FRAME_MS = (FRAME_LENGTH * 1000) / DEVICE_SAMPLE_RATE;

async function renderListening() {
  const hook = renderHook(() => usePitchDetector());
  await waitFor(() => expect(hook.result.current.status).toBe("listening"));
  return hook;
}

/** 正弦波を1フレーム、録音のコールバックへ渡す */
async function playSine(callback: AudioReadyCallback | null, hz: number, amplitude: number, frame: number) {
  now = START + frame * FRAME_MS;
  const pcm = Float32Array.from(
    { length: FRAME_LENGTH },
    (_, i) => amplitude * Math.sin((2 * Math.PI * hz * (frame * FRAME_LENGTH + i)) / DEVICE_SAMPLE_RATE),
  );
  await act(async () => {
    callback?.({ buffer: { getChannelData: () => pcm, sampleRate: DEVICE_SAMPLE_RATE } });
  });
}

let dateSpy: jest.SpyInstance;

beforeEach(() => {
  now = START;
  recorders.length = 0;
  dateSpy = jest.spyOn(Date, "now").mockImplementation(() => now);
});

afterEach(() => {
  dateSpy.mockRestore();
});

describe("usePitchDetector に録音の波形を流す（本物の検出器に通す）", () => {
  it.each([
    ["6弦 E2", 82.41],
    ["1弦 E4", 329.63],
  ])("%sを鳴らすと、その高さと入力レベルを返す", async (_name, hz) => {
    const { result } = await renderListening();

    for (let frame = 0; frame < 5; frame++) await playSine(recorders[0].audioReady, hz, 0.1, frame);

    expect(Math.abs(1200 * Math.log2((result.current.hz ?? 0) / hz))).toBeLessThanOrEqual(1);
    // 振幅0.1の正弦波のRMSは0.0707（約-23 dBFS）
    expect(result.current.inputLevelDb).toBeCloseTo(-23, 0);
  });

  it("一時停止の直後に遅れて届いたフレームでは、周波数も入力レベルも更新しない", async () => {
    const { result } = await renderListening();
    const lateCallback = recorders[0].audioReady;
    await playSine(lateCallback, 110, 0.1, 0);
    expect(result.current.hz).not.toBeNull();

    await act(async () => result.current.pause());
    for (let frame = 1; frame < 6; frame++) await playSine(lateCallback, 110, 0.1, frame);

    expect(result.current.hz).toBeNull();
    expect(result.current.inputLevelDb).toBeNull();
  });
});
