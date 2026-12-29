import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { colors } from "@/shared/theme";
import { getTermsConsentedAt, markTermsConsented } from "@/shared/services/storage";
import { ConsentScreen } from "../screens/ConsentScreen";

type Props = {
  children: ReactNode;
};

/**
 * 利用規約とプライバシーポリシーに同意するまで、childrenの代わりに同意画面を出す
 * 同意の記録を読めなかったときは、同意していないものとして扱う
 */
export function ConsentGate({ children }: Props) {
  const [status, setStatus] = useState<"loading" | "required" | "consented">("loading");

  useEffect(() => {
    getTermsConsentedAt().then(
      (consentedAt) => setStatus(consentedAt === null ? "required" : "consented"),
      () => setStatus("required"),
    );
  }, []);

  const handleAgree = () => {
    setStatus("consented");
    // 保存できなくても使い始められるようにする。次に起動したときに同意画面がもう一度出る
    markTermsConsented().catch((error) => console.error("[consent] 同意の記録に失敗", error));
  };

  if (status === "consented") return children;
  if (status === "required") return <ConsentScreen onAgree={handleAgree} />;
  return <View style={{ flex: 1, backgroundColor: colors.surface }} />;
}
