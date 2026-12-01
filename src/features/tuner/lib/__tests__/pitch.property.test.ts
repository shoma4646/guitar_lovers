import * as fc from "fast-check";
import { tuningPresets, TUNING_PRESET_KEYS } from "@/shared/constants/tuning";
import { centsBetween, frequencyToNote, nearestStringInPreset, noteToFrequency, noteToMidi } from "../pitch";

/** 実装の対応表に頼らず期待値を出すための、幹音のCからの半音数 */
const NATURAL_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as const;
type Natural = keyof typeof NATURAL_SEMITONES;
const NATURALS = Object.keys(NATURAL_SEMITONES) as Natural[];

/** 黒鍵の半音数ごとの、シャープ表記とフラット表記の幹音 */
const BLACK_KEYS: Record<number, { sharpOf: Natural; flatOf: Natural }> = {
  1: { sharpOf: "C", flatOf: "D" },
  3: { sharpOf: "D", flatOf: "E" },
  6: { sharpOf: "F", flatOf: "G" },
  8: { sharpOf: "G", flatOf: "A" },
  10: { sharpOf: "A", flatOf: "B" },
};

const ALMOST_ZERO_CENTS = 1e-6;
const midiArb = fc.integer({ min: 24, max: 96 });

function namesOf(midi: number): string[] {
  const octave = Math.floor(midi / 12) - 1;
  const semitone = midi % 12;
  const blackKey = BLACK_KEYS[semitone];
  if (blackKey) return [`${blackKey.sharpOf}#${octave}`, `${blackKey.flatOf}b${octave}`];
  const natural = NATURALS.find((letter) => NATURAL_SEMITONES[letter] === semitone);
  if (!natural) throw new Error(`幹音が見つからない: ${semitone}`);
  return [`${natural}${octave}`];
}

describe("noteToMidi の性質", () => {
  it("MIDI 24〜96 のどの音でも、シャープ表記・フラット表記ともに同じMIDI番号になる", () => {
    fc.assert(
      fc.property(midiArb, (midi) => {
        for (const name of namesOf(midi)) {
          expect(noteToMidi(name)).toBe(midi);
        }
      }),
    );
  });
});

describe("noteToFrequency と frequencyToNote の往復", () => {
  it("音名の基準周波数を音に戻すと同じMIDI番号・音名・オクターブで、ずれはほぼ0セント", () => {
    fc.assert(
      fc.property(midiArb, (midi) => {
        for (const name of namesOf(midi)) {
          const detected = frequencyToNote(noteToFrequency(name));
          expect(detected.midi).toBe(noteToMidi(name));
          expect(noteToMidi(`${detected.noteName}${detected.octave}`)).toBe(midi);
          expect(Math.abs(detected.cents)).toBeLessThan(ALMOST_ZERO_CENTS);
        }
      }),
    );
  });

  it("60〜1200Hz のどの周波数でも、ずれは±50セント以内で、音名・オクターブ・セントから元の周波数に戻せる", () => {
    fc.assert(
      fc.property(fc.double({ min: 60, max: 1200, noNaN: true }), (hz) => {
        const detected = frequencyToNote(hz);
        expect(Math.abs(detected.cents)).toBeLessThanOrEqual(50 + ALMOST_ZERO_CENTS);
        const restored =
          noteToFrequency(`${detected.noteName}${detected.octave}`) * Math.pow(2, detected.cents / 1200);
        expect(restored).toBeCloseTo(hz, 6);
      }),
    );
  });
});

describe("チューニングプリセットの性質", () => {
  const presetStringArb = fc
    .constantFrom(...TUNING_PRESET_KEYS)
    .chain((key) =>
      fc.record({ key: fc.constant(key), index: fc.integer({ min: 0, max: tuningPresets[key].notes.length - 1 }) }),
    );

  it("どのプリセットのどの弦でも、その弦の基準音はその弦としてほぼ0セントで判定される", () => {
    fc.assert(
      fc.property(presetStringArb, ({ key, index }) => {
        const { notes } = tuningPresets[key];
        const nearest = nearestStringInPreset(noteToFrequency(notes[index]), notes);
        expect(nearest?.index).toBe(index);
        expect(Math.abs(nearest?.cents ?? Number.NaN)).toBeLessThan(ALMOST_ZERO_CENTS);
      }),
    );
  });

  it("どの弦でも、基準音から±50セント以内のずれはその弦のずれとして判定される", () => {
    fc.assert(
      fc.property(presetStringArb, fc.double({ min: -50, max: 50, noNaN: true }), ({ key, index }, offset) => {
        const { notes } = tuningPresets[key];
        const hz = noteToFrequency(notes[index]) * Math.pow(2, offset / 1200);
        const nearest = nearestStringInPreset(hz, notes);
        expect(nearest?.index).toBe(index);
        expect(nearest?.cents ?? Number.NaN).toBeCloseTo(offset, 6);
      }),
    );
  });

  const standard = tuningPresets.standard.notes;

  it.each(standard.map((_note, index) => [6 - index, index] as const))(
    "半音下げの%i弦は、スタンダードのちょうど100セント下",
    (_stringNumber, index) => {
      const cents = centsBetween(
        noteToFrequency(tuningPresets.halfStepDown.notes[index]),
        noteToFrequency(standard[index]),
      );
      expect(cents).toBeCloseTo(-100, 6);
    },
  );

  it.each(standard.map((_note, index) => [6 - index, index] as const))(
    "ドロップDの%i弦は、6弦だけスタンダードの200セント下で、他は同じ",
    (stringNumber, index) => {
      const cents = centsBetween(noteToFrequency(tuningPresets.dropD.notes[index]), noteToFrequency(standard[index]));
      expect(cents).toBeCloseTo(stringNumber === 6 ? -200 : 0, 6);
    },
  );
});
