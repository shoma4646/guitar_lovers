/** 選べる拍子（メトロノームの1小節の拍数）。6は6/8のように8分音符6つで1小節とし、BPMも8分音符の速さで数える */
export const BEATS_PER_BAR_OPTIONS = [2, 3, 4, 6] as const;

export type BeatsPerBar = (typeof BEATS_PER_BAR_OPTIONS)[number];

/** 拍子を選んでいないフレーズ・動画で使う拍子 */
export const DEFAULT_BEATS_PER_BAR: BeatsPerBar = 4;

const NEXT_BEATS_PER_BAR: Record<BeatsPerBar, BeatsPerBar> = { 4: 3, 3: 2, 2: 6, 6: 4 };

/** 拍の点を押すたびに切り替わる、次の拍子 */
export function nextBeatsPerBar(current: BeatsPerBar): BeatsPerBar {
  return NEXT_BEATS_PER_BAR[current];
}
