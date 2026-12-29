import { PracticeScreen } from "@/features/practice/screens/PracticeScreen";
import { usePracticeStore } from "@/stores/practice";

export default function Practice() {
  return <PracticeScreen key={usePracticeStore((s) => s.dataResetCount)} />;
}
