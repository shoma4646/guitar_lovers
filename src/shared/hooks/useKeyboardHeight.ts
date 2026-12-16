import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

/** 表示中のソフトウェアキーボードの高さを返す。出ていなければ0。マウント前から出ていたキーボードは、次に通知が届くまで0のまま */
export function useKeyboardHeight(): number {
  // Keyboard.metrics()は閉じ終わるまで高さを返し、閉じる途中で読むと0へ戻す通知を受け取れないため、初期値に使わない
  const [height, setHeight] = useState(0);

  useEffect(() => {
    // AndroidにはkeyboardWillShow / keyboardWillHideが届かない
    const [showEvent, hideEvent] =
      Platform.OS === "ios"
        ? (["keyboardWillShow", "keyboardWillHide"] as const)
        : (["keyboardDidShow", "keyboardDidHide"] as const);
    const showSubscription = Keyboard.addListener(showEvent, (event) => {
      Keyboard.scheduleLayoutAnimation(event);
      setHeight(event.endCoordinates.height);
    });
    const hideSubscription = Keyboard.addListener(hideEvent, (event) => {
      Keyboard.scheduleLayoutAnimation(event);
      setHeight(0);
    });
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  return height;
}
