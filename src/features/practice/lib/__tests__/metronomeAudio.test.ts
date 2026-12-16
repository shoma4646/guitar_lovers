import * as fc from "fast-check";
import { AudioContext } from "react-native-audio-api";
import { createMetronomeAudio } from "../metronomeAudio";

jest.mock("react-native-audio-api", () => ({
  AudioManager: { setAudioSessionOptions: jest.fn() },
  AudioContext: jest.fn(),
}));

/** 呼ばれた処理を、指定した順番どおりの所要時間だけかけて終える偽物 */
function setUpFakeContext(latenciesMs: number[]) {
  const native = { running: false, closed: false, inFlight: 0, maxInFlight: 0, calls: 0 };
  const operate = async (running: boolean) => {
    if (native.closed) throw new Error("closed");
    native.inFlight += 1;
    native.maxInFlight = Math.max(native.maxInFlight, native.inFlight);
    const latency = latenciesMs[native.calls % latenciesMs.length];
    native.calls += 1;
    await new Promise<void>((resolve) => setTimeout(resolve, latency));
    native.running = running;
    native.inFlight -= 1;
  };
  (AudioContext as unknown as jest.Mock).mockImplementation(() => ({
    resume: () => operate(true),
    suspend: () => operate(false),
    close: async () => {
      native.closed = true;
    },
  }));
  return native;
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("createMetronomeAudio", () => {
  it("再開と一時停止をどんな間隔で繰り返しても、同時には実行せず、最後に頼んだ状態で落ち着く", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.record({ resume: fc.boolean(), waitMs: fc.integer({ min: 0, max: 200 }) }), {
          minLength: 1,
          maxLength: 15,
        }),
        fc.array(fc.integer({ min: 0, max: 150 }), { minLength: 1, maxLength: 5 }),
        async (requests, latenciesMs) => {
          const native = setUpFakeContext(latenciesMs);
          const audio = createMetronomeAudio();

          for (const request of requests) {
            if (request.resume) void audio.resume();
            else audio.suspend();
            await jest.advanceTimersByTimeAsync(request.waitMs);
          }
          await jest.advanceTimersByTimeAsync(15 * 150);

          expect(native.maxInFlight).toBeLessThanOrEqual(1);
          expect(native.inFlight).toBe(0);
          expect(native.running).toBe(requests[requests.length - 1].resume);
        },
      ),
    );
  });

  it("閉じた後の一時停止と、閉じる前に順番待ちだった再開は実行しない", async () => {
    const native = setUpFakeContext([100]);
    const audio = createMetronomeAudio();
    void audio.resume();
    await jest.advanceTimersByTimeAsync(10);
    audio.suspend();
    void audio.resume();
    audio.close();
    audio.suspend();
    await jest.advanceTimersByTimeAsync(1_000);

    expect(native.closed).toBe(true);
    expect(native.calls).toBe(1);
  });
});
