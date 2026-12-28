/**
 * タブナビゲーションレイアウト
 *
 * Stitch DESIGN.md（modern_guitarist）準拠:
 * - 下部タブバー: warm surface 背景 + outline-variant の細い上罫線
 * - アクティブタブ: primary-container を 10% 透過した pill 背景 + primary 色
 * - 非アクティブタブ: outline 色
 * - ラベル: label-sm (13px / 600)
 * - 上部ヘッダーは画面ごとに自前で描画する（Stitch では画面によりレイアウトが異なるため）
 */

import { Text } from "react-native";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TAB_BAR_ICON_STYLE, TabIcon } from "@/shared/components/molecules/TabIcon";
import { colors, textStyles } from "@/shared/theme";
import {
  TAB_BAR_PADDING_TOP,
  TAB_LABEL_MARGIN_TOP,
  TAB_LABEL_MAX_FONT_SIZE_MULTIPLIER,
} from "@/shared/constants/layout";
import { scalesTabLabel, useTabBarContentHeight } from "@/shared/hooks/useTabBarContentHeight";

const TAB_LABEL_STYLE = { ...textStyles.labelSm, marginTop: TAB_LABEL_MARGIN_TOP };

/** 文字サイズの拡大に上限を付け、1タブの幅に入らない分は縮めるラベル */
function ScalableTabLabel({ children, color }: { children: string; color: string }) {
  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      maxFontSizeMultiplier={TAB_LABEL_MAX_FONT_SIZE_MULTIPLIER}
      style={[TAB_LABEL_STYLE, { color, textAlign: "center" }]}
    >
      {children}
    </Text>
  );
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const contentHeight = useTabBarContentHeight();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.outlineVariant,
          borderTopWidth: 1,
          height: contentHeight + insets.bottom,
          paddingTop: TAB_BAR_PADDING_TOP,
          paddingBottom: insets.bottom,
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.outline,
        tabBarIconStyle: TAB_BAR_ICON_STYLE,
        // 幅の広い端末でも高さの計算と同じ縦並びにする。既定では幅768以上で横並びに変わる
        tabBarLabelPosition: "below-icon",
        tabBarLabelStyle: TAB_LABEL_STYLE,
        // iOSで関数を渡すと、ライブラリが付ける「練習, tab, 1 of 3」の読み上げが無くなる
        ...(scalesTabLabel() ? { tabBarLabel: ScalableTabLabel } : {}),
      }}
    >
      <Tabs.Screen
        name="practice"
        options={{
          title: "練習",
          tabBarIcon: ({ focused }) => (
            <TabIcon name="timer" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: "進捗",
          tabBarIcon: ({ focused }) => (
            <TabIcon name="insights" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="tuner"
        options={{
          title: "チューナー",
          tabBarIcon: ({ focused }) => (
            <TabIcon name="tune" focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}
