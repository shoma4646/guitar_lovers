/** フレーズの拍子を選ぶ行 */

import { Text, View } from "react-native";
import { Chip } from "@/shared/components/atoms/Chip";
import { BEATS_PER_BAR_OPTIONS, type BeatsPerBar } from "@/shared/constants/meter";
import { colors } from "@/shared/theme";

type Props = { value: BeatsPerBar; onChange: (beatsPerBar: BeatsPerBar) => void };

export function BeatsPerBarPicker({ value, onChange }: Props) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ fontSize: 12, fontWeight: "600", color: colors.onSurfaceVariant }}>拍子</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="拍子" style={{ flexDirection: "row", gap: 8 }}>
        {BEATS_PER_BAR_OPTIONS.map((beats) => (
          <Chip key={beats} label={`${beats}拍`} selected={beats === value} onPress={() => onChange(beats)} grow />
        ))}
      </View>
      {value === 6 && (
        <Text style={{ fontSize: 12, color: colors.onSurfaceVariant }}>6/8拍子など。BPMは8分音符の速さで数えます</Text>
      )}
    </View>
  );
}
