/**
 * 設定画面のリマインド通知セクション
 *
 * 通知のON/OFF、送信時刻（自動 or 30分刻みの手動指定）、次回の予定を表示する。
 * OSで通知が許可されていない場合は、届かないことを伝え、許可の取り直しか端末の設定への導線を出す
 */

import { View, Text, Pressable, Linking, type AccessibilityActionEvent } from "react-native";
import { colors, spacing } from "@/shared/theme";
import { Icon } from "@/shared/components/atoms/Icon";
import { Toggle } from "@/shared/components/atoms/Toggle";
import { ReadErrorCard } from "@/shared/components/molecules/ReadErrorCard";
import { readStatus, refetchAll } from "@/shared/lib/readFailure";
import { useHoldRepeat } from "@/shared/hooks/useHoldRepeat";
import { useReminderSettings } from "@/features/reminder/api/useReminderSettings";
import { useReminderPermission } from "@/features/reminder/api/useReminderPermission";
import { useNextReminderPlan } from "@/features/reminder/api/useNextReminderPlan";
import { useUpdateReminderSettings } from "@/features/reminder/api/useUpdateReminderSettings";
import { useRetryReminderSync } from "@/features/reminder/api/useRetryReminderSync";
import { ensureReminderPermission } from "@/features/reminder/services/reminderScheduler";
import {
  formatReminderTime,
  formatReminderTimeForSpeech,
  shiftReminderTime,
} from "@/features/reminder/lib/reminderTime";
import type { ReminderTime } from "@/shared/lib/schemas/reminderSettings";

const STEP_MINUTES = 30;
const DEFAULT_MANUAL_TIME: ReminderTime = { hour: 20, minute: 0 };
const AUTO_TIME_LABEL = "自動（ふだんの練習時刻に合わせる）";

const rowPadding = { paddingHorizontal: spacing.lg, paddingVertical: spacing.md };
const borderedRow = [rowPadding, { borderBottomWidth: 1, borderBottomColor: colors.divider }];

function formatFireAt(date: Date): string {
  const time = `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
  return `${date.getMonth() + 1}/${date.getDate()} ${time}`;
}

type StepButtonProps = {
  icon: "add" | "remove";
  accessibilityLabel: string;
  disabled: boolean;
  onStep: () => void;
};

function StepButton({ icon, accessibilityLabel, disabled, onStep }: StepButtonProps) {
  const hold = useHoldRepeat(onStep, disabled);
  return (
    <Pressable
      onPress={hold.onPress}
      onPressIn={hold.onPressIn}
      onPressOut={hold.onPressOut}
      disabled={disabled}
      className="items-center justify-center active:opacity-70"
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: colors.surfaceContainerLow,
        opacity: disabled ? 0.4 : 1,
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint="長押しで連続変更"
      accessibilityState={{ disabled }}
    >
      <Icon name={icon} size={20} color={colors.onSurface} />
    </Pressable>
  );
}

export function ReminderSettingsSection() {
  const settingsQuery = useReminderSettings();
  const { data: settings } = settingsQuery;
  const { data: permission, refetch: refetchPermission } = useReminderPermission();
  const { data: nextPlan } = useNextReminderPlan();
  const { mutate: updateSettings } = useUpdateReminderSettings();
  const { mutate: retrySync, isPending: isRetryingSync } = useRetryReminderSync();

  if (readStatus(settingsQuery) === "error") {
    return (
      <View style={borderedRow}>
        <ReadErrorCard title="リマインド設定を読み込めませんでした" onRetry={() => refetchAll(settingsQuery)} />
      </View>
    );
  }

  if (!settings || !permission) {
    return null;
  }

  // トグルは設定値のみを表す。OS許可の有無は別行で案内する
  const isActive = settings.enabled;
  const isBlockedByOs = !permission.granted && !permission.canAskAgain;
  const canRequestPermission = isActive && !permission.granted && permission.canAskAgain;
  const showSyncFailure = isActive && permission.granted && nextPlan?.syncFailed === true;

  const handleToggle = async (value: boolean) => {
    if (!value) {
      updateSettings({ enabled: false });
      return;
    }
    if (!permission.granted) {
      if (isBlockedByOs) {
        void Linking.openSettings();
        return;
      }
      const granted = await ensureReminderPermission();
      void refetchPermission();
      if (!granted) return;
    }
    updateSettings({ enabled: true });
  };

  const baseTime = settings.timeOverride ?? (nextPlan?.fireAt
    ? { hour: nextPlan.fireAt.getHours(), minute: nextPlan.fireAt.getMinutes() as ReminderTime["minute"] }
    : DEFAULT_MANUAL_TIME);
  const canShift = (deltaMinutes: number) => {
    const shifted = shiftReminderTime(baseTime, deltaMinutes);
    return shifted.hour !== baseTime.hour || shifted.minute !== baseTime.minute;
  };
  const canShiftEarlier = canShift(-STEP_MINUTES);
  const canShiftLater = canShift(STEP_MINUTES);

  const handleShift = (deltaMinutes: number) => {
    if (!canShift(deltaMinutes)) return;
    updateSettings({ timeOverride: shiftReminderTime(baseTime, deltaMinutes) });
  };

  const handleTimeAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === "increment") handleShift(STEP_MINUTES);
    if (event.nativeEvent.actionName === "decrement") handleShift(-STEP_MINUTES);
  };

  return (
    <View>
      <View className="flex-row items-center justify-between" style={borderedRow}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text className="text-body-md" style={{ color: colors.onSurface }}>
            練習リマインド
          </Text>
          <Text className="text-caption" style={{ color: colors.onSurfaceVariant }}>
            前回のBPMと今日の目標をお知らせします。次回の予約はアプリを開いたときに更新されます
          </Text>
        </View>
        <Toggle
          value={isActive}
          onValueChange={(value) => void handleToggle(value)}
          accessibilityLabel="練習リマインド"
        />
      </View>

      {isBlockedByOs && (
        <Pressable
          onPress={() => void Linking.openSettings()}
          className="flex-row items-center justify-between active:opacity-70"
          style={borderedRow}
          accessibilityRole="button"
          accessibilityLabel="端末の設定を開く"
        >
          <Text className="text-body-md" style={{ color: colors.onSurfaceVariant, flex: 1 }}>
            端末の設定で通知が許可されていません
          </Text>
          <Text className="text-body-md" style={{ color: colors.primary }}>
            設定を開く
          </Text>
        </Pressable>
      )}

      {canRequestPermission && (
        <Pressable
          onPress={() => void handleToggle(true)}
          className="flex-row items-center justify-between active:opacity-70"
          style={borderedRow}
          accessibilityRole="button"
          accessibilityLabel="通知を許可する"
        >
          <Text className="text-body-md" style={{ color: colors.onSurfaceVariant, flex: 1 }}>
            通知が許可されていません
          </Text>
          <Text className="text-body-md" style={{ color: colors.primary }}>
            許可する
          </Text>
        </Pressable>
      )}

      <View className="flex-row items-center justify-between" style={borderedRow}>
        <View
          style={{ flex: 1, paddingRight: 12 }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="リマインドの時刻"
          accessibilityValue={{
            text: settings.timeOverride ? formatReminderTimeForSpeech(settings.timeOverride) : AUTO_TIME_LABEL,
          }}
          accessibilityActions={[
            { name: "increment", label: "30分遅くする" },
            { name: "decrement", label: "30分早くする" },
          ]}
          onAccessibilityAction={handleTimeAction}
        >
          <Text className="text-body-md" style={{ color: colors.onSurface }}>
            時刻
          </Text>
          <Text className="text-caption" style={{ color: colors.onSurfaceVariant }}>
            {settings.timeOverride ? formatReminderTime(settings.timeOverride) : AUTO_TIME_LABEL}
          </Text>
        </View>
        <View className="flex-row items-center" style={{ gap: 8 }}>
          <StepButton
            icon="remove"
            accessibilityLabel="時刻を30分早くする"
            disabled={!canShiftEarlier}
            onStep={() => handleShift(-STEP_MINUTES)}
          />
          <StepButton
            icon="add"
            accessibilityLabel="時刻を30分遅くする"
            disabled={!canShiftLater}
            onStep={() => handleShift(STEP_MINUTES)}
          />
        </View>
      </View>

      {settings.timeOverride && (
        <Pressable
          onPress={() => updateSettings({ timeOverride: null })}
          className="active:opacity-70"
          style={borderedRow}
          accessibilityRole="button"
          accessibilityLabel="時刻を自動に戻す"
        >
          <Text className="text-body-md" style={{ color: colors.primary }}>
            自動に戻す
          </Text>
        </Pressable>
      )}

      <View style={rowPadding}>
        <Text className="text-caption" style={{ color: colors.onSurfaceVariant }}>
          {isActive && !permission.granted
            ? "端末の設定で通知がオフのため、リマインドは届きません"
            : showSyncFailure && nextPlan?.fireAt
              ? `予約の更新に失敗しました（いまの予約: ${formatFireAt(nextPlan.fireAt)}）`
              : showSyncFailure
                ? "予約に失敗しました"
                : isActive && nextPlan?.fireAt
                  ? `次回: ${formatFireAt(nextPlan.fireAt)}`
                  : isActive
                    ? "フレーズを保存すると予約されます"
                    : "リマインドはオフです"}
        </Text>
        {showSyncFailure && (
          <Pressable
            onPress={() => retrySync()}
            disabled={isRetryingSync}
            className="active:opacity-70"
            style={{ minHeight: 44, justifyContent: "center", opacity: isRetryingSync ? 0.4 : 1 }}
            accessibilityRole="button"
            accessibilityLabel="もう一度予約する"
            accessibilityState={{ disabled: isRetryingSync, busy: isRetryingSync }}
          >
            <Text className="text-body-md" style={{ color: colors.primary }}>
              もう一度予約する
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
