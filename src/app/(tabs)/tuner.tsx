import { TunerScreen } from "@/features/tuner/screens/TunerScreen";
import { usePracticeStore } from "@/stores/practice";

export default function Tuner() {
  return <TunerScreen key={usePracticeStore((s) => s.dataResetCount)} />;
}
