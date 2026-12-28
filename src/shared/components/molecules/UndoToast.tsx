/**
 * 取り消し操作付きの知らせ
 *
 * 削除などの直後に画面下へ出し、「元に戻す」で直前の操作を取り消せるようにする。
 * 表示と消すタイミングは呼び出し側が決める。
 */

import { useEffect, useRef } from "react";
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  Text,
  View,
  findNodeHandle,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { colors, radius, shadows } from "@/shared/theme";
import { useAnnounceOnChange } from "@/shared/hooks/useAnnounceOnChange";

type Props = {
  /** 何をしたかの知らせ。表示したときに読み上げる */
  message: string;
  onUndo: () => void;
  style?: StyleProp<ViewStyle>;
};

/** 知らせの文言と「元に戻す」ボタンを1行に並べて出し、表示したら「元に戻す」へ読み上げのフォーカスを移す */
export function UndoToast({ message, onUndo, style }: Props) {
  useAnnounceOnChange(message);
  const undoButtonRef = useRef<View>(null);

  useEffect(() => {
    // Web版のfindNodeHandleは例外を投げ、画面ごと落ちる
    if (Platform.OS === "web") return;
    const handle = findNodeHandle(undoButtonRef.current);
    if (handle !== null) AccessibilityInfo.setAccessibilityFocus(handle);
  }, [message]);

  return (
    <View
      testID="undo-toast"
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingLeft: 16,
          paddingRight: 4,
          borderRadius: radius.lg,
          backgroundColor: colors.inverseSurface,
          ...shadows.layered,
        },
        style,
      ]}
    >
      <Text
        maxFontSizeMultiplier={1.3}
        style={{ flex: 1, paddingVertical: 12, fontSize: 14, color: colors.inverseOnSurface }}
      >
        {message}
      </Text>
      <Pressable
        ref={undoButtonRef}
        onPress={onUndo}
        accessibilityRole="button"
        accessibilityLabel="元に戻す"
        className="active:opacity-70"
        style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: "center" }}
      >
        <Text maxFontSizeMultiplier={1.3} style={{ fontSize: 14, fontWeight: "700", color: colors.inversePrimary }}>
          元に戻す
        </Text>
      </Pressable>
    </View>
  );
}
