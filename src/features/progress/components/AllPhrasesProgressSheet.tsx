/**
 * フレーズの上達 全件シート
 *
 * 画面本体では上限4件までしか出せない上達中／卒業フレーズを、上限なしで一覧表示する。
 */

import { useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { SegmentedControl, type SegmentedItem } from "@/shared/components/atoms/SegmentedControl";
import { semantic } from "@/shared/theme/semantic";
import { PhraseProgressList } from "@/features/progress/components/PhraseProgressList";
import { GraduatedPhraseList } from "@/features/progress/components/GraduatedPhraseList";
import type {
  GraduatedPhraseSummary,
  PhraseProgressSummary,
} from "@/features/progress/lib/phraseProgress";
import type { PracticePhrase } from "@/shared/types/models";

type PhraseKind = "active" | "graduated";

type Props = {
  visible: boolean;
  onClose: () => void;
  inProgress: PhraseProgressSummary[];
  graduated: GraduatedPhraseSummary[];
  /** 開いたときに表示するセグメント（画面側で選択中だった方を引き継ぐ） */
  initialKind: PhraseKind;
  /** 行を押したときに呼ぶ */
  onSelect: (summary: PhraseProgressSummary) => void;
  /** 卒業の行の「目標を上げる」を押したときに呼ぶ */
  onRaiseTarget: (phrase: PracticePhrase) => void;
  /** シートが閉じ終わった後に呼ぶ */
  onDismissed?: () => void;
};

export function AllPhrasesProgressSheet({
  visible,
  onClose,
  inProgress,
  graduated,
  initialKind,
  onSelect,
  onRaiseTarget,
  onDismissed,
}: Props) {
  const [kind, setKind] = useState<PhraseKind>(initialKind);
  const [wasVisible, setWasVisible] = useState(visible);
  // シートは閉じても描画され続けるため、開くたびに画面側の選択へ合わせ直す。
  // useEffect だと開いた最初の1フレームに前回のタブが映るので、描画中に更新する
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setKind(initialKind);
  }

  const items: SegmentedItem<PhraseKind>[] = [
    { value: "active", label: "上達中", suffix: `${inProgress.length}` },
    {
      value: "graduated",
      label: "卒業",
      suffix: `${graduated.length}`,
      suffixColor: semantic.graduated,
    },
  ];

  return (
    <BottomSheet visible={visible} onClose={onClose} title="フレーズの上達" scrollable={false} onDismissed={onDismissed}>
      <SegmentedControl
        items={items}
        value={kind}
        onChange={setKind}
        role="tab"
        accessibilityLabel="進捗の種類"
      />
      <ScrollView testID="all-phrases-progress-scroll" style={styles.scroll} showsVerticalScrollIndicator={false}>
        {kind === "active" ? (
          <PhraseProgressList
            items={inProgress}
            onSelect={onSelect}
            emptyReason={graduated.length > 0 ? "allGraduated" : "noPhrases"}
          />
        ) : (
          <GraduatedPhraseList items={graduated} onSelect={onSelect} onRaiseTarget={onRaiseTarget} />
        )}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
    marginTop: 12,
  },
});
