/**
 * 初回の同意画面
 *
 * YouTube Developer Policies III.A（機能を使う前にプライバシーポリシーへの同意を得ること、
 * YouTube利用規約へのリンクと、利用により同意したことになる旨を示すこと）への対応
 */

import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/shared/components/atoms/Button";
import { Card } from "@/shared/components/molecules/Card";
import { LinkRow } from "@/shared/components/molecules/LinkRow";
import { SCREEN_HORIZONTAL_PADDING, contentWidthStyle } from "@/shared/constants/layout";
import { GOOGLE_PRIVACY_URL, PRIVACY_POLICY_URL, YOUTUBE_TERMS_URL } from "@/shared/constants/links";
import { colors, spacing } from "@/shared/theme";

type Props = {
  onAgree: () => void;
};

export function ConsentScreen({ onAgree }: Props) {
  return (
    <SafeAreaView edges={["top", "bottom"]} className="flex-1 bg-surface">
      <ScrollView
        contentContainerStyle={{
          ...contentWidthStyle,
          flexGrow: 1,
          justifyContent: "center",
          paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
          paddingVertical: spacing["3xl"],
        }}
      >
        <Text
          accessibilityRole="header"
          style={{ fontSize: 22, fontWeight: "800", color: colors.onSurface }}
        >
          使い始める前に
        </Text>
        <Text
          className="text-body-md"
          style={{ color: colors.onSurfaceVariant, marginTop: spacing.md, marginBottom: spacing.xl }}
        >
          このアプリは、動画の再生にYouTube API Servicesを利用しています。「同意して始める」を押すと、次の3つに同意したものとみなされます。
        </Text>
        <Card padding={0}>
          <LinkRow label="YouTube利用規約" url={YOUTUBE_TERMS_URL} />
          <LinkRow label="Googleプライバシーポリシー" url={GOOGLE_PRIVACY_URL} />
          <LinkRow label="このアプリのプライバシーポリシー" url={PRIVACY_POLICY_URL} isLast />
        </Card>
      </ScrollView>
      <View
        style={{
          ...contentWidthStyle,
          paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
          paddingVertical: spacing.md,
        }}
      >
        <Button label="同意して始める" size="lg" fullWidth onPress={onAgree} />
      </View>
    </SafeAreaView>
  );
}
