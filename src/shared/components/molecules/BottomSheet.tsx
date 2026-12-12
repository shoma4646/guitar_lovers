/**
 * 下から出るシート
 *
 * 1画面に収まらない情報の逃がし先。ドラッグでの段階切り替えは持たず、開くか閉じるかだけにする。
 */

import { useEffect, useRef, type ReactNode } from "react";
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconButton } from "../atoms/IconButton";
import { colors, radius } from "@/shared/theme";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";
import { EASING, ms } from "@/shared/lib/motion";

type Props = {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** シートの最大高さ（ウィンドウの高さに対する割合） */
  maxHeightRatio?: number;
  /** 見出しの最大行数。超えた分は省略記号で切る */
  titleNumberOfLines?: number;
  /** 閉じるボタンを右上に出す */
  showCloseButton?: boolean;
  /**
   * 閉じ終わった後に呼ぶ。続けて別のモーダルを開くときは、ここで開く
   * （iOSは表示中のモーダルから2枚目を重ねて出せないため、閉じ終わるのを待つ必要がある）
   */
  onDismissed?: () => void;
  /**
   * 中身を縦スクロールで包む（既定 true）。高さの上限を超えた中身にも届くようにする。
   * 中身が自前でスクロールを持つシートは false にして二重にしない
   */
  scrollable?: boolean;
  /** スクロールの外、シートの下端に固定して出す中身（記録ボタンなど） */
  footer?: ReactNode;
  /** 未保存の入力がある。trueの間は、利用者が閉じようとしたとき破棄してよいか確認してから閉じる */
  hasUnsavedInput?: boolean;
};

const DISCARD_CONFIRM_TITLE = "入力した内容を破棄しますか？";

export function BottomSheet({
  visible,
  onClose,
  title,
  children,
  maxHeightRatio = 0.9,
  titleNumberOfLines = 2,
  showCloseButton = true,
  onDismissed,
  scrollable = true,
  footer,
  hasUnsavedInput = false,
}: Props) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  const onDismissedRef = useRef(onDismissed);
  const wasVisibleRef = useRef(visible);

  useEffect(() => {
    onDismissedRef.current = onDismissed;
  }, [onDismissed]);

  useEffect(() => {
    // ModalのonDismissはiOSでしか呼ばれないため、他のプラットフォームでは閉じた時点で通知する
    if (Platform.OS !== "ios" && wasVisibleRef.current && !visible) {
      onDismissedRef.current?.();
    }
    wasVisibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    progress.value = withTiming(visible ? 1 : 0, {
      duration: ms(reduced, "normal"),
      easing: EASING.decelerate,
    });
  }, [visible, reduced, progress]);

  const sheetStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 40 }],
  }));

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value * 0.55 }));

  const requestClose = () => {
    if (!hasUnsavedInput) {
      onClose();
      return;
    }
    Alert.alert(DISCARD_CONFIRM_TITLE, undefined, [
      { text: "編集を続ける", style: "cancel" },
      { text: "破棄する", style: "destructive", onPress: onClose },
    ]);
  };

  // iOSの数字キーボードには閉じるキーが無く、背景タップがキーボードを閉じる唯一の手段になるため
  const handleBackdropPress = () => {
    if (Keyboard.isVisible()) {
      Keyboard.dismiss();
      return;
    }
    requestClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={requestClose}
      onDismiss={Platform.OS === "ios" ? onDismissed : undefined}
    >
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.inverseSurface }, backdropStyle]}
        >
          {/* 全画面の背景を読み上げ対象にすると、開いた直後のフォーカスが見出しより先にここへ当たるため外す */}
          <Pressable
            testID="bottom-sheet-backdrop"
            accessible={false}
            importantForAccessibility="no"
            accessibilityElementsHidden
            onPress={handleBackdropPress}
            style={{ flex: 1 }}
          />
        </Animated.View>

        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <Animated.View
            testID="bottom-sheet"
            accessibilityViewIsModal
            onAccessibilityEscape={requestClose}
            style={[
              {
                // 割合で書くと高さが中身で決まる親を基準に計算され、シートが中身より縮むため数値で渡す
                maxHeight: windowHeight * maxHeightRatio,
                backgroundColor: colors.surface,
                borderTopLeftRadius: radius.xl,
                borderTopRightRadius: radius.xl,
                paddingTop: 8,
                paddingHorizontal: 16,
                paddingBottom: insets.bottom + 16,
              },
              sheetStyle,
            ]}
          >
            <View
              accessible={false}
              style={{
                width: 36,
                height: 5,
                borderRadius: 3,
                backgroundColor: colors.outlineVariant,
                alignSelf: "center",
              }}
            />
            <View
              testID="bottom-sheet-header"
              style={{
                minHeight: 44,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Text
                testID="bottom-sheet-title"
                accessibilityRole="header"
                numberOfLines={titleNumberOfLines}
                maxFontSizeMultiplier={1.3}
                style={{ flexShrink: 1, fontSize: 17, fontWeight: "800", color: colors.onSurface }}
              >
                {title}
              </Text>
              {showCloseButton ? (
                <IconButton
                  name="close"
                  accessibilityLabel="閉じる"
                  onPress={requestClose}
                  style={{ marginRight: -10 }}
                />
              ) : null}
            </View>
            {scrollable ? (
              <ScrollView
                testID="bottom-sheet-scroll"
                style={{ flexShrink: 1 }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {children}
              </ScrollView>
            ) : (
              children
            )}
            {footer != null ? <View testID="bottom-sheet-footer">{footer}</View> : null}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}
