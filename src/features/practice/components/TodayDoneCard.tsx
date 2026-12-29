import { useMemo } from "react";
import { Text, View } from "react-native";
import { Button } from "@/shared/components/atoms/Button";
import { Icon } from "@/shared/components/atoms/Icon";
import { Card } from "@/shared/components/molecules/Card";
import { usePracticeDay } from "@/shared/hooks/usePracticeDay";
import { practiceDayToDate } from "@/shared/lib/practiceDay";
import { colors, fontSize } from "@/shared/theme";
import { usePhraseAttempts } from "@/features/practice/api/usePhraseAttempts";
import { usePracticeSessions } from "@/features/progress/api/usePracticeSessions";
import { calcStats } from "@/features/progress/lib/calcStats";
import { useNextReminderPlan } from "@/features/reminder/api/useNextReminderPlan";
import { formatFireAt } from "@/features/reminder/lib/reminderTime";

type Props = {
  /** 「もう1本練習する」を押したとき */
  onStartExtra: () => void;
};

/** 今日の分をすべて終えたときに、今日の1本の代わりに出すカード */
export function TodayDoneCard({ onStartExtra }: Props) {
  const { data: sessions } = usePracticeSessions();
  const { data: attempts } = usePhraseAttempts();
  const practiceDay = usePracticeDay();
  const fireAt = useNextReminderPlan().data?.fireAt;

  const weeklyPracticeDays = useMemo(
    () =>
      sessions && attempts
        ? calcStats(sessions, attempts, practiceDayToDate(practiceDay)).weeklyPracticeDays
        : undefined,
    [sessions, attempts, practiceDay],
  );

  const details = [
    ...(weeklyPracticeDays !== undefined ? [`今週の練習日数 ${weeklyPracticeDays}日`] : []),
    ...(fireAt ? [`次は${formatFireAt(fireAt)}にお知らせ`] : []),
  ];

  return (
    <Card style={{ gap: 12 }}>
      <View
        testID="today-done-summary"
        accessible
        accessibilityLabel={["今日の練習は完了", ...details].join("。")}
        style={{ gap: 4 }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name="check_circle" size={24} color={colors.primary} />
          <Text style={{ flex: 1, fontSize: fontSize.headingLg, fontWeight: "800", color: colors.onSurface }}>
            今日の練習は完了
          </Text>
        </View>
        {details.map((detail) => (
          <Text key={detail} style={{ fontSize: 13, color: colors.onSurfaceVariant }}>
            {detail}
          </Text>
        ))}
      </View>
      <Button label="もう1本練習する" onPress={onStartExtra} variant="outline" fullWidth />
    </Card>
  );
}
