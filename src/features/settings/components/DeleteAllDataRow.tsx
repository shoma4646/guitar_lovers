/** 端末に保存した全てのデータを、確認してから消す行 */

import { AccessibilityInfo, Alert, Pressable, Text } from "react-native";
import { colors, spacing } from "@/shared/theme";
import { useDeleteAllData } from "../api/useDeleteAllData";

export function DeleteAllDataRow() {
  const { mutate: deleteAll, isPending } = useDeleteAllData();

  const runDelete = () =>
    deleteAll(undefined, {
      onSuccess: () => {
        AccessibilityInfo.announceForAccessibility("すべてのデータを削除しました");
        Alert.alert("すべてのデータを削除しました");
      },
      onError: (error) => {
        console.error("[settings] 全データの削除に失敗", error);
        Alert.alert("削除できませんでした", "時間をおいて、もう一度お試しください");
      },
    });

  const confirmDelete = () =>
    Alert.alert(
      "すべてのデータを削除しますか？",
      "フレーズ・練習の記録・お気に入り・最近見た動画・設定が、この端末から消えます。元に戻せません。",
      [
        { text: "キャンセル", style: "cancel" },
        { text: "削除する", style: "destructive", onPress: runDelete },
      ],
    );

  return (
    <Pressable
      onPress={confirmDelete}
      disabled={isPending}
      className="active:opacity-70"
      style={{
        minHeight: 44,
        justifyContent: "center",
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.md,
        opacity: isPending ? 0.5 : 1,
      }}
      accessibilityRole="button"
      accessibilityState={{ disabled: isPending }}
    >
      <Text className="text-body-md" style={{ color: colors.error }}>
        すべてのデータを削除
      </Text>
    </Pressable>
  );
}
