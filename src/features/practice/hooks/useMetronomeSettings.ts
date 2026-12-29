import { usePracticeStore } from "@/stores/practice";

/** メトロノームの表示・操作に使う現在のBPM・ON/OFF・1小節の拍数を返す。音は鳴らさない */
export function useMetronomeSettings() {
  const bpm = usePracticeStore((s) => s.metronomeBpm);
  const enabled = usePracticeStore((s) => s.metronomeEnabled);
  const beatsPerBar = usePracticeStore((s) => s.metronomeBeatsPerBar);
  return { bpm, enabled, beatsPerBar };
}
