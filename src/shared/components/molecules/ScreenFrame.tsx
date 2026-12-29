/**
 * タブ画面の骨格
 *
 * iPhone 16 Pro ではスクロールさせずに1画面へ収める。小さい端末や文字サイズ拡大で
 * 作業領域が足りないときだけスクロールへ切り替え、操作不能になるのを防ぐ。
 */

import { useEffect, useRef, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "@/shared/theme";
import { SCREEN_HORIZONTAL_PADDING, contentWidthStyle } from "@/shared/constants/layout";
import { useFitsOneScreen } from "@/shared/hooks/useFitsOneScreen";

type Props = {
  children: ReactNode;
  /** 画面下端の余白。練習中バーのように自前で下に置く要素があるときに調整する */
  paddingBottom?: number;
  /**
   * 収まらないときに画面全体をスクロールへ切り替えるか。下端に固定したい要素を持つ子が
   * 自前でスクロール領域を分けるときは false にする
   */
  scrollWhenOverflow?: boolean;
};

export function ScreenFrame({ children, paddingBottom = 12, scrollWhenOverflow = true }: Props) {
  const fits = useFitsOneScreen();
  const scrollable = !fits && scrollWhenOverflow;
  const scrollRef = useRef<ScrollView>(null);
  const wasScrollableRef = useRef(scrollable);
  useEffect(() => {
    // 新アーキテクチャのiOS ScrollViewは中身が縮んでも位置を補正しないため、無効化時に先頭へ戻さないと上端が切れたまま戻せなくなる
    if (wasScrollableRef.current && !scrollable) {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
    wasScrollableRef.current = scrollable;
  }, [scrollable]);

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: colors.surface }}>
      {/* 切り替えで部品の種類を変えると中の画面が作り直されるため、常にScrollViewを描いてscrollEnabledだけ切り替える */}
      <ScrollView
        ref={scrollRef}
        testID="screen-frame-scroll"
        scrollEnabled={scrollable}
        // Modal内のタッチも親のScrollViewに届くため、既定のneverだとキーボード表示中のシート内ボタンが1回目のタップを食われる
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={scrollable ? { flexGrow: 1 } : { flex: 1 }}
      >
        <View
          testID="screen-frame-content"
          style={{ ...contentWidthStyle, flex: 1, paddingHorizontal: SCREEN_HORIZONTAL_PADDING, paddingBottom, gap: 12 }}
        >
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
