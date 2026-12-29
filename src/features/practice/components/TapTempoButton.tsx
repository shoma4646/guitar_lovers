/** 動画に合わせて叩き、テンポを測るボタン */

import { useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { Button } from "@/shared/components/atoms/Button";
import { addTap, MIN_TAPS, tempoFromTaps } from "@/features/practice/lib/tempo";

type Props = {
  /** テンポ（BPM。丸めていない）が出るたびに呼ぶ */
  onTempo: (bpm: number) => void;
  /** 測ったテンポを読み上げる文にする */
  announcement: (bpm: number) => string;
};

export function TapTempoButton({ onTempo, announcement }: Props) {
  const tapsRef = useRef<number[]>([]);
  const [tapCount, setTapCount] = useState(0);
  const [tempo, setTempo] = useState<number | null>(null);

  const handleTap = () => {
    tapsRef.current = addTap(tapsRef.current, Date.now());
    setTapCount(tapsRef.current.length);
    const measured = tempoFromTaps(tapsRef.current);
    setTempo(measured);
    if (measured === null) return;
    onTempo(measured);
    AccessibilityInfo.announceForAccessibility(announcement(measured));
  };

  const label =
    tempo !== null
      ? `約${Math.round(tempo)} BPM（続けて叩くと調整）`
      : tapCount > 0
        ? `あと${MIN_TAPS - tapCount}回タップ`
        : "タップでテンポを測る";
  return (
    <Button
      label={label}
      accessibilityLabel="タップでテンポを測る"
      accessibilityHint="動画に合わせて4回以上押す"
      variant="tonal"
      size="sm"
      onPress={handleTap}
      fullWidth
    />
  );
}
