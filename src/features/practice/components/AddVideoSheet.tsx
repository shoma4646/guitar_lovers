/**
 * 動画追加シート
 *
 * ヘッダーの「＋」から開き、YouTube URLを貼り付けて動画を読み込む。
 * コピー済みのURLは貼り付けボタン1回で読み込める（iOS 16以上はOS標準の貼り付けボタン）。
 * 直前に読み込んだ動画が再生できなかった場合は、開いた時点でそのエラーの案内を先に出す。
 */

import { useState } from "react";
import { View, Text, Pressable } from "react-native";
import * as Clipboard from "expo-clipboard";
import { BottomSheet } from "@/shared/components/molecules/BottomSheet";
import { Button } from "@/shared/components/atoms/Button";
import { Icon } from "@/shared/components/atoms/Icon";
import { SectionLabel } from "@/shared/components/atoms/SectionLabel";
import { TextField } from "@/shared/components/atoms/TextField";
import { colors, radius } from "@/shared/theme";
import { provisionalVideoTitle } from "@/shared/lib/videoTitle";
import { useAnnounceOnChange } from "@/shared/hooks/useAnnounceOnChange";
import { usePracticeStore, extractStartSeconds, extractVideoId } from "@/stores/practice";
import { useRecentVideos } from "@/features/practice/api/useRecentVideos";
import { useConfirmPhraseSwitch } from "@/features/practice/hooks/useConfirmPhraseSwitch";
import { describePlayerError, describePlayerErrorTitle } from "@/features/practice/lib/playerError";

type Props = {
  visible: boolean;
  onClose: () => void;
  /** シートが閉じ終わった後に呼ぶ */
  onDismissed?: () => void;
};

type SheetError = { kind: "url" } | { kind: "emptyClipboard" } | { kind: "player"; code: number };

/** シート内に表示する最近見た動画の件数 */
const RECENT_COUNT = 3;

function describeSheetError(error: SheetError): { title: string; message: string } {
  if (error.kind === "url") {
    return {
      title: "YouTubeの動画URLではないようです",
      message: "youtube.com または youtu.be から始まるURLを貼り付けてください。",
    };
  }
  if (error.kind === "emptyClipboard") {
    return {
      title: "コピーされたURLがありません",
      message: "YouTubeアプリで動画の［共有］→［コピー］を押してから、もう一度お試しください。",
    };
  }
  return { title: describePlayerErrorTitle(error.code), message: describePlayerError(error.code) };
}

export function AddVideoSheet({ visible, onClose, onDismissed }: Props) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState<SheetError | null>(null);

  const loadVideo = usePracticeStore((s) => s.loadVideo);
  const playerError = usePracticeStore((s) => s.playerError);
  const { data: recents = [] } = useRecentVideos();
  const confirmSwitch = useConfirmPhraseSwitch();

  // 開いた瞬間だけリセットする。開いている間にplayerErrorが変化しても入力中のURLを消さない。
  // 描画中に直すのは、開いた直後の1回目の描画で前回のエラーを表示・読み上げしないため
  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setUrl("");
      setError(playerError !== null ? { kind: "player", code: playerError } : null);
    }
  }

  const shownError = error !== null ? describeSheetError(error) : null;
  useAnnounceOnChange(visible && shownError !== null ? `${shownError.title}。${shownError.message}` : null);

  const openVideo = (videoId: string, title: string, startSeconds?: number) => {
    confirmSwitch(() => {
      loadVideo(videoId, title, { startSeconds });
      onClose();
    });
  };

  const handleSubmit = (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return;
    const videoId = extractVideoId(trimmed);
    if (!videoId) {
      setError({ kind: "url" });
      return;
    }
    // openVideoはconfirmSwitch経由のAlertを挟むことがあり、Alert表示中はネイティブモーダルが
    // 入力を遮るため、ここで別途「送信中」の無効化状態を持つ必要はない
    openVideo(videoId, provisionalVideoTitle(videoId), extractStartSeconds(trimmed) ?? undefined);
  };

  const handlePastedText = (text: string) => {
    setUrl(text);
    if (!text.trim()) {
      setError({ kind: "emptyClipboard" });
      return;
    }
    handleSubmit(text);
  };

  const pasteFromClipboard = () => {
    Clipboard.getStringAsync()
      .catch(() => "")
      .then(handlePastedText);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      onDismissed={onDismissed}
      title="動画を追加"
      hasTouchedInput={url.trim() !== ""}
    >
      <View style={{ gap: 16, paddingTop: 8, paddingBottom: 8 }}>
        {Clipboard.isPasteButtonAvailable ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Text style={{ flex: 1, fontSize: 14, color: colors.onSurface }}>
              コピーしたURLを貼り付けて読み込む
            </Text>
            <Clipboard.ClipboardPasteButton
              onPress={(data) =>
                data.type === "text" ? handlePastedText(data.text) : setError({ kind: "url" })
              }
              acceptedContentTypes={["plain-text", "url"]}
              backgroundColor={colors.primaryFixed}
              foregroundColor={colors.onPrimaryFixedVariant}
              cornerStyle="capsule"
              displayMode="iconAndLabel"
              style={{ height: 44, width: 120 }}
            />
          </View>
        ) : (
          <Button
            label="URLを貼り付けて読み込む"
            icon="content_paste"
            variant="tonal"
            fullWidth
            onPress={pasteFromClipboard}
          />
        )}

        <View style={{ flexDirection: "row", gap: 8 }}>
          <TextField
            value={url}
            onChangeText={(text) => {
              setUrl(text);
              setError(null);
            }}
            placeholder="https://youtube.com/watch?v=..."
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            autoFocus
            onSubmitEditing={() => handleSubmit(url)}
            style={{ flex: 1 }}
            accessibilityLabel="YouTube URL入力"
          />
          <Button label="読み込む" onPress={() => handleSubmit(url)} disabled={url.trim() === ""} />
        </View>

        {shownError !== null && (
          <View
            accessible
            accessibilityRole="alert"
            style={{
              gap: 4,
              padding: 12,
              borderRadius: radius.md,
              backgroundColor: colors.errorContainer,
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: "700", color: colors.onErrorContainer }}>
              {shownError.title}
            </Text>
            <Text style={{ fontSize: 13, color: colors.onErrorContainer }}>
              {shownError.message}
            </Text>
          </View>
        )}

        {recents.length > 0 && (
          <View style={{ gap: 8 }}>
            <SectionLabel>最近見た動画</SectionLabel>
            {recents.slice(0, RECENT_COUNT).map((video) => (
              <Pressable
                key={video.videoId}
                onPress={() => openVideo(video.videoId, video.title)}
                className="active:opacity-80"
                style={{ flexDirection: "row", alignItems: "center", gap: 12, height: 44 }}
                accessibilityRole="button"
                accessibilityLabel={`${video.title}を開く`}
              >
                <Icon name="history" size={18} color={colors.onSurfaceVariant} />
                <Text style={{ flex: 1, fontSize: 14, color: colors.onSurface }} numberOfLines={1}>
                  {video.title}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </BottomSheet>
  );
}
