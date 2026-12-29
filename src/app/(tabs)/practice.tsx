import { PracticeScreen } from "@/features/practice/screens/PracticeScreen";
import { useStoreReviewOnFocus } from "@/features/review/hooks/useStoreReviewOnFocus";
import { usePracticeStore } from "@/stores/practice";

export default function Practice() {
  useStoreReviewOnFocus();
  return <PracticeScreen key={usePracticeStore((s) => s.dataResetCount)} />;
}
