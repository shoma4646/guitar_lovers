/**
 * アプリルートレイアウト
 *
 * Stitch DESIGN.md（modern_guitarist）準拠の warm off-white 背景に統一する。
 * Stack ヘッダーは Tabs グループでは非表示にし、画面ごとに自前のヘッダーを描く方針。
 */

import "../../global.css";
import { useEffect } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { QueryClientProvider } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { ReducedMotionConfig, ReduceMotion } from "react-native-reanimated";
import { colors } from "@/shared/theme";
import { ErrorBoundary } from "@/shared/components/molecules/ErrorBoundary";
import { ConsentGate } from "@/features/consent/components/ConsentGate";
import { ReminderBridge } from "@/features/reminder/components/ReminderBridge";
import { PracticeDraftKeeper } from "@/features/practice/components/PracticeDraftKeeper";
import { RecentVideoRecorder } from "@/features/practice/components/RecentVideoRecorder";
import { VideoTitleResolver } from "@/features/practice/components/VideoTitleResolver";
import { REMINDER_DATA_TYPE } from "@/features/reminder/lib/planReminder";
import { connectQueryFocusToAppState } from "@/shared/lib/queryFocus";
import { removeExpiredBackups } from "@/shared/services/storage";
import { createAppQueryClient } from "@/shared/lib/createAppQueryClient";

// このハンドラはアプリが前面のときだけ呼ばれる。練習中にリマインドのバナーを出さない
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const isReminder = notification.request.content.data?.type === REMINDER_DATA_TYPE;
    return {
      shouldShowBanner: !isReminder,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    };
  },
});

const queryClient = createAppQueryClient();

export default function RootLayout() {
  useEffect(() => connectQueryFocusToAppState(), []);
  useEffect(() => {
    void removeExpiredBackups();
  }, []);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ReducedMotionConfig mode={ReduceMotion.System} />
        <StatusBar style="dark" backgroundColor={colors.surface} />
        <ConsentGate>
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: colors.surface },
              headerTintColor: colors.onSurface,
              contentStyle: { backgroundColor: colors.surface },
              headerShadowVisible: false,
              animation: "fade",
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="+not-found" options={{ headerShown: false }} />
          </Stack>
          <ReminderBridge />
          <RecentVideoRecorder />
          <VideoTitleResolver />
          <PracticeDraftKeeper />
        </ConsentGate>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
