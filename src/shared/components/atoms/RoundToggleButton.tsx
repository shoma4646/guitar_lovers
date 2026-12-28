import { Pressable, type StyleProp, type ViewStyle } from "react-native";
import Animated, { type AnimatedStyle } from "react-native-reanimated";
import { Icon, type IconName } from "./Icon";
import { colors } from "@/shared/theme";

const SIZE = 44;

type Props = {
  name: IconName;
  /** 動いているか。動いている間は塗り、止まっている間は薄い背景にする */
  active: boolean;
  onPress: () => void;
  /** 読み上げ用のラベル（必須） */
  accessibilityLabel: string;
  /** ラベルを変えずにオン・オフを読ませるなら switch、押すたびにラベルを変えるなら button */
  accessibilityRole: "switch" | "button";
  /** アイコンだけに付ける動き */
  iconStyle?: StyleProp<AnimatedStyle<ViewStyle>>;
};

/** 開始と停止を切り替える丸いボタン。動いているかどうかが色で分かる */
export function RoundToggleButton({
  name,
  active,
  onPress,
  accessibilityLabel,
  accessibilityRole,
  iconStyle,
}: Props) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        width: SIZE,
        height: SIZE,
        borderRadius: SIZE / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: active ? colors.primary : colors.surfaceContainer,
      }}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityRole === "switch" ? { checked: active } : undefined}
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.View style={iconStyle}>
        <Icon name={name} size={20} color={active ? colors.onPrimary : colors.onSurfaceVariant} />
      </Animated.View>
    </Pressable>
  );
}
