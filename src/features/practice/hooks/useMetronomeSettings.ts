import { usePracticeStore } from "@/stores/practice";

/** メトロノームの1小節の拍数（先頭拍を強拍として鳴らす） */
export const METRONOME_BEATS_PER_BAR = 4;

/** メトロノームの表示・操作に使う現在のBPM・ON/OFF・1小節の拍数を返す。音は鳴らさない */
export function useMetronomeSettings() {
  const bpm = usePracticeStore((s) => s.metronomeBpm);
  const enabled = usePracticeStore((s) => s.metronomeEnabled);
  return { bpm, enabled, beatsPerBar: METRONOME_BEATS_PER_BAR };
}
