import { ProgressScreen } from "@/features/progress/screens/ProgressScreen";
import { useStoreReviewOnFocus } from "@/features/review/hooks/useStoreReviewOnFocus";
import { usePracticeStore } from "@/stores/practice";

export default function Progress() {
  useStoreReviewOnFocus();
  return <ProgressScreen key={usePracticeStore((s) => s.dataResetCount)} />;
}
