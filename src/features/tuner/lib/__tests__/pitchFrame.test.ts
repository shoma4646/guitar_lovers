import * as fc from "fast-check";
import { tuningPresets, type TuningPresetKey } from "@/shared/constants/tuning";
import { noteToFrequency } from "../pitch";
import { createPitchFrameProcessor, MIN_VOLUME_RMS } from "../pitchFrame";

const FRAME_LENGTH = 4096;

/** 続けて録音したときのように、フレームをまたいで位相がつながった正弦波を流し、最後の結果を返す */
function feedSine(hz: number, sampleRate: number, amplitude: number, frames = 5): number | null {
  const processor = createPitchFrameProcessor();
  let result: number | null = null;
  for (let frame = 0; frame < frames; frame++) {
    const pcm = Float32Array.from(
      { length: FRAME_LENGTH },
      (_, i) => amplitude * Math.sin((2 * Math.PI * hz * (frame * FRAME_LENGTH + i)) / sampleRate),
    );
    result = processor.process(pcm, sampleRate, (frame * FRAME_LENGTH * 1000) / sampleRate);
  }
  return result;
}

const anyString = fc
  .record({
    preset: fc.constantFrom<TuningPresetKey>("standard", "halfStepDown", "dropD"),
    index: fc.integer({ min: 0, max: 5 }),
    detuneCents: fc.double({ min: -50, max: 50, noNaN: true }),
  })
  .map(({ preset, index, detuneCents }) => noteToFrequency(tuningPresets[preset].notes[index]) * 2 ** (detuneCents / 1200));
const anySampleRate = fc.constantFrom(44100, 48000);

describe("createPitchFrameProcessor（本物の検出器に通す）", () => {
  it("どの弦・ずれ・サンプルレートでも、鳴らした高さから±1セント以内になる", () => {
    fc.assert(
      fc.property(anyString, anySampleRate, (hz, sampleRate) => {
        const detected = feedSine(hz, sampleRate, 0.1);
        expect(detected).not.toBeNull();
        expect(Math.abs(1200 * Math.log2((detected ?? 0) / hz))).toBeLessThanOrEqual(1);
      }),
    );
  });

  it("下限より小さい音は、音程が合っていても検出しない", () => {
    fc.assert(
      fc.property(anyString, anySampleRate, (hz, sampleRate) => {
        // 正弦波のRMSは振幅の1/√2
        expect(feedSine(hz, sampleRate, MIN_VOLUME_RMS * Math.SQRT2 * 0.9)).toBeNull();
      }),
    );
  });

  it("reset すると、直前の音のオクターブ上でもすぐ新しい音として返す", () => {
    const processor = createPitchFrameProcessor();
    const sine = (hz: number) =>
      Float32Array.from({ length: FRAME_LENGTH }, (_, i) => 0.1 * Math.sin((2 * Math.PI * hz * i) / 44100));
    processor.process(sine(110), 44100, 0);
    processor.reset();

    expect(processor.process(sine(220), 44100, 93)).toBeCloseTo(220, 0);
  });
});
