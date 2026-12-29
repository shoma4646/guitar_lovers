import { ProgressScreen } from "@/features/progress/screens/ProgressScreen";
import { usePracticeStore } from "@/stores/practice";

export default function Progress() {
  return <ProgressScreen key={usePracticeStore((s) => s.dataResetCount)} />;
}
