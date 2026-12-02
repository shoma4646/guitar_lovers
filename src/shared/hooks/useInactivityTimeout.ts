import { useCallback, useEffect, useRef, useState } from "react";

/**
 * enabledの間、最後の操作（markActivity）から、またはenabledになってからtimeoutMs経つとisInactiveをtrueにする
 * markActivityは無操作状態から戻るときだけ再レンダリングを起こすため、高頻度に呼んでよい
 * @param timeoutMs - 無操作とみなすまでの時間（ミリ秒）
 * @param enabled - 計測するか。falseの間はisInactiveが常にfalseになる
 */
export function useInactivityTimeout(
  timeoutMs: number,
  enabled: boolean,
): { isInactive: boolean; markActivity: () => void } {
  const [isInactive, setIsInactive] = useState(false);
  const isInactiveRef = useRef(false);
  const lastActivityAtRef = useRef(0);

  useEffect(() => {
    if (!enabled || isInactive) return;
    lastActivityAtRef.current = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      const remainingMs = lastActivityAtRef.current + timeoutMs - Date.now();
      if (remainingMs > 0) {
        timer = setTimeout(check, remainingMs);
        return;
      }
      isInactiveRef.current = true;
      setIsInactive(true);
    };
    timer = setTimeout(check, timeoutMs);
    return () => clearTimeout(timer);
  }, [enabled, isInactive, timeoutMs]);

  useEffect(() => {
    if (enabled) return;
    isInactiveRef.current = false;
    setIsInactive(false);
  }, [enabled]);

  const markActivity = useCallback(() => {
    lastActivityAtRef.current = Date.now();
    if (!isInactiveRef.current) return;
    isInactiveRef.current = false;
    setIsInactive(false);
  }, []);

  return { isInactive: enabled && isInactive, markActivity };
}
