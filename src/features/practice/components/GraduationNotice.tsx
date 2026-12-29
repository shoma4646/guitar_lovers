import { useEffect, useState } from "react";
import { AccessibilityInfo, Text, View } from "react-native";
import { Button } from "@/shared/components/atoms/Button";
import { Icon } from "@/shared/components/atoms/Icon";
import { colors, fontSize } from "@/shared/theme";
import { semantic } from "@/shared/theme/semantic";

/** 卒業の知らせの内容と操作 */
export type Graduation = {
  visible: boolean;
  phraseName: string;
  startBpm: number;
  reachedBpm: number;
  /** このフレーズを記録した日数（今回を含む） */
  practicedDays: number;
  /** 主ボタンで続けること: 次の1本を始める、今日は終える、次のフレーズを探す */
  continuation: "nextPhrase" | "finish" | "findPhrase";
  /** 閉じる。次の1本を始めるときは、閉じ終わってから始める */
  onClose: () => void;
  /** 閉じ終わったとき */
  onDismissed: () => void;
  onOpenGraduatedList: () => void;
  onFindNextPhrase: () => void;
};

/** 知らせが出てから、ボタンの操作を受け付けるまでの時間 */
const PRESS_GUARD_MS = 600;

/** 卒業したフレーズの名前・BPMの伸び・練習した日数 */
export function GraduationSummary({ graduation }: { graduation: Graduation }) {
  const { phraseName, startBpm, reachedBpm, practicedDays } = graduation;
  const spoken = `${phraseName}、開始${startBpm}から${reachedBpm}BPMに到達、練習した日数${practicedDays}日`;

  // シートの中身だけが切り替わりフォーカスが移らないため、読み上げで伝える
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(`卒業しました。${spoken}`);
  }, [spoken]);

  return (
    <View
      testID="graduation-summary"
      accessible
      accessibilityLabel={spoken}
      style={{ alignItems: "center", gap: 8, paddingVertical: 16 }}
    >
      <Icon name="trophy" size={48} color={semantic.graduated} />
      <Text style={{ fontSize: fontSize.headingLg, fontWeight: "800", color: colors.onSurface, textAlign: "center" }}>
        {phraseName}
      </Text>
      <Text style={{ fontSize: 20, fontWeight: "800", color: semantic.graduated, fontVariant: ["tabular-nums"] }}>
        開始 {startBpm}・到達 {reachedBpm} BPM
      </Text>
      <Text style={{ fontSize: 14, color: colors.onSurfaceVariant }}>練習した日数 {practicedDays}日</Text>
    </View>
  );
}

/** 卒業の知らせの下端に固定するボタン */
export function GraduationActions({ graduation }: { graduation: Graduation }) {
  const { continuation, onClose, onOpenGraduatedList, onFindNextPhrase } = graduation;
  const [shownAt] = useState(() => Date.now());

  // 記録ボタンと同じ位置に出るため、記録ボタンの二度押しで知らせを見ないまま閉じるのを防ぐ
  const guarded = (action: () => void) => () => {
    if (Date.now() - shownAt >= PRESS_GUARD_MS) action();
  };

  return (
    <View style={{ gap: 8, paddingTop: 8 }}>
      {continuation === "findPhrase" ? (
        <Button label="次のフレーズを探す" onPress={guarded(onFindNextPhrase)} variant="primary" fullWidth />
      ) : (
        <Button
          label={continuation === "nextPhrase" ? "次の1本へ" : "今日は終わる"}
          onPress={guarded(onClose)}
          variant="primary"
          fullWidth
        />
      )}
      <Button label="卒業一覧を見る" onPress={guarded(onOpenGraduatedList)} variant="outline" fullWidth />
    </View>
  );
}
