import type { ReactNode } from "react";
import { StyleSheet, Text, type StyleProp, type TextStyle } from "react-native";
import { colors, textStyles } from "@/shared/theme";

type Props = {
  children: ReactNode;
  /** 余白など、置く場所ごとの調整 */
  style?: StyleProp<TextStyle>;
};

/** 画面とシートの中で、ひとまとまりの項目の上に置く小さな見出し。読み上げでも見出しとして扱う */
export function SectionLabel({ children, style }: Props) {
  return (
    <Text accessibilityRole="header" numberOfLines={1} style={[styles.label, style]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  label: {
    flexShrink: 1,
    fontSize: textStyles.labelSm.fontSize,
    fontWeight: textStyles.labelSm.fontWeight,
    lineHeight: textStyles.labelSm.lineHeight,
    letterSpacing: textStyles.labelSm.letterSpacing,
    color: colors.onSurfaceVariant,
  },
});
