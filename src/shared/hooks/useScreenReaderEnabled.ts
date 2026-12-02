import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** スクリーンリーダー（VoiceOver / TalkBack）が有効かを返し、切り替わりにも追従する。判定が届くまではfalse */
export function useScreenReaderEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((value) => {
      if (mounted) setEnabled(value);
    });
    const subscription = AccessibilityInfo.addEventListener("screenReaderChanged", setEnabled);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  return enabled;
}
