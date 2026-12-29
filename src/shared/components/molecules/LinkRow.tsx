import { Linking, Pressable, Text } from "react-native";
import { colors, spacing } from "@/shared/theme";

/** カードの中に縦に並べる行の余白 */
export const rowStyle = { paddingHorizontal: spacing.lg, paddingVertical: spacing.md };

/** カードの中に縦に並べる行の間の線 */
export const rowDividerStyle = { borderBottomWidth: 1, borderBottomColor: colors.divider };

type LinkRowProps = {
  label: string;
  isLast?: boolean;
} & ({ url: string } | { onPress: () => void });

function openUrl(url: string) {
  Linking.openURL(url).catch(() => {
    // URLを開けない場合は何もしない(端末側の制約等)
  });
}

/** カードの中に並べ、押すとURLをブラウザで開く行。アプリの外へ別の方法で移るときはonPressを渡す */
export function LinkRow({ label, isLast, ...target }: LinkRowProps) {
  const handlePress = "url" in target ? () => openUrl(target.url) : target.onPress;

  return (
    <Pressable
      onPress={handlePress}
      className="flex-row items-center justify-between active:opacity-70"
      style={[rowStyle, isLast ? undefined : rowDividerStyle]}
      accessibilityRole="link"
      accessibilityLabel={label}
    >
      <Text className="text-body-md" style={{ flexShrink: 1, color: colors.onSurface }}>
        {label}
      </Text>
      <Text style={{ color: colors.outline, fontSize: 18 }}>{"›"}</Text>
    </Pressable>
  );
}
