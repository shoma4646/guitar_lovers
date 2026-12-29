/**
 * 進捗画面
 *
 * iPhone 16 Pro で縦スクロールなしの1画面に収める構成:
 * ヘッダー(最近の記録/シェア/設定) → 今週のカード（練習日数+連続日数+週バー）
 * → 上達中/卒業のセグメント → フレーズ一覧（余った高さに収まる行数） → 今日の1本を開くボタン。
 * 手動記録の追加・全件表示はシートへ逃がす。
 * 記録の読み出しに失敗したときは、0件の表示ではなく読み込みエラーと再読み込みだけを出す。
 * フレーズが1本も無いときは、一覧のカードの中に案内と主ボタンをまとめる。
 * 読み込み中は0件の表示や主ボタンを出さず、同じ配置の読み込み表示にする。
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, Share, StyleSheet, ActivityIndicator, type LayoutChangeEvent } from "react-native";
import { useRouter } from "expo-router";
import { Icon } from "@/shared/components/atoms/Icon";
import { IconButton } from "@/shared/components/atoms/IconButton";
import { Button } from "@/shared/components/atoms/Button";
import { SegmentedControl, type SegmentedItem } from "@/shared/components/atoms/SegmentedControl";
import { Card } from "@/shared/components/molecules/Card";
import { ScreenFrame } from "@/shared/components/molecules/ScreenFrame";
import { ReadErrorCard } from "@/shared/components/molecules/ReadErrorCard";
import { readStatus, refetchAll } from "@/shared/lib/readFailure";
import { colors } from "@/shared/theme";
import { semantic } from "@/shared/theme/semantic";
import type { PracticePhrase, PracticeSession, PracticeStats } from "@/shared/types/models";
import { ErrorBoundary } from "@/shared/components/molecules/ErrorBoundary";
import { useRunAfterDismiss } from "@/shared/hooks/useRunAfterDismiss";
import { usePracticeDay } from "@/shared/hooks/usePracticeDay";
import { practiceDayToDate } from "@/shared/lib/practiceDay";
import { usePracticeStore } from "@/stores/practice";
import { useConfirmPhraseSwitch } from "@/features/practice/hooks/useConfirmPhraseSwitch";
import { usePracticeSessions } from "@/features/progress/api/usePracticeSessions";
import { useSavePracticeSession } from "@/features/progress/api/useSavePracticeSession";
import { useDeletePracticeSession } from "@/features/progress/api/useDeletePracticeSession";
import { usePracticePhrases } from "@/features/practice/api/usePracticePhrases";
import { usePhraseAttempts } from "@/features/practice/api/usePhraseAttempts";
import { PhraseEditSheet } from "@/features/practice/components/PhraseEditSheet";
import type { PhraseEditRequest } from "@/features/practice/lib/phraseEdit";
import { pickExtraEntry, pickTodayPick } from "@/features/practice/lib/progression";
import { useTodayMenu } from "@/features/practice/hooks/useTodayMenu";
import { calcStats } from "@/features/progress/lib/calcStats";
import { fitListRows, legacyListRows } from "@/features/progress/lib/fitListRows";
import { usePhraseProgressSummaries } from "@/features/progress/hooks/usePhraseProgressSummaries";
import { WeekBarChart, WeekBarChartPlaceholder } from "@/features/progress/components/WeekBarChart";
import { AddSessionModal } from "@/features/progress/components/AddSessionModal";
import { PhraseProgressList } from "@/features/progress/components/PhraseProgressList";
import { GraduatedPhraseList } from "@/features/progress/components/GraduatedPhraseList";
import { RecentSessionsSheet } from "@/features/progress/components/RecentSessionsSheet";
import { PhraseHistorySheet } from "@/features/progress/components/PhraseHistorySheet";
import { AllPhrasesProgressSheet } from "@/features/progress/components/AllPhrasesProgressSheet";

/** 一覧の高さを測る前に表示する上限行数（超過時は最終行が「他N本を見る」になる） */
const LIST_UNMEASURED_MAX_ROWS = 4;

/** 高さが足りなくても一覧に表示する最低行数 */
const LIST_MIN_ROWS = 1;

const LIST_CARD_PADDING = 12;

/** 「他N本を見る」（sm ボタン）を測る前に使う高さ */
const SHOW_MORE_DEFAULT_HEIGHT = 44;

/** 読み込み中に主ボタン（lg）の代わりに空けておく高さ */
const PRIMARY_BUTTON_HEIGHT = 52;

type PhraseKind = "active" | "graduated";

export function ProgressScreen() {
  const router = useRouter();
  const startPhrasePractice = usePracticeStore((s) => s.startPhrasePractice);
  const setPracticeSubTab = usePracticeStore((s) => s.setPracticeSubTab);
  const setAddVideoSheetOpen = usePracticeStore((s) => s.setAddVideoSheetOpen);
  const confirmSwitch = useConfirmPhraseSwitch();

  const sessionsQuery = usePracticeSessions();
  const attemptsQuery = usePhraseAttempts();
  const phrasesQuery = usePracticePhrases();
  const { data: sessions = [] } = sessionsQuery;
  const { data: attempts = [] } = attemptsQuery;
  const { data: phrases = [] } = phrasesQuery;
  const { mutateAsync: saveSession } = useSavePracticeSession();
  const { mutate: deleteSession } = useDeletePracticeSession();
  const { inProgress, graduated } = usePhraseProgressSummaries();

  const [selectedPhraseKind, setSelectedPhraseKind] = useState<PhraseKind | undefined>(undefined);
  const graduatedListRequested = usePracticeStore((s) => s.graduatedListRequested);
  const clearGraduatedListRequest = usePracticeStore((s) => s.clearGraduatedListRequest);
  useEffect(() => {
    if (!graduatedListRequested) return;
    setSelectedPhraseKind("graduated");
    clearGraduatedListRequest();
  }, [graduatedListRequested, clearGraduatedListRequest]);
  const [showRecentSheet, setShowRecentSheet] = useState(false);
  const [showAllPhrasesSheet, setShowAllPhrasesSheet] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [historyPhraseId, setHistoryPhraseId] = useState<string | null>(null);
  const historySummary = [...inProgress, ...graduated].find((summary) => summary.phrase.id === historyPhraseId);
  const [editRequest, setEditRequest] = useState<PhraseEditRequest | null>(null);
  const [listAreaHeight, setListAreaHeight] = useState<number | undefined>(undefined);
  const [rowHeight, setRowHeight] = useState<number | undefined>(undefined);
  const [showMoreHeight, setShowMoreHeight] = useState(SHOW_MORE_DEFAULT_HEIGHT);
  const { schedule: runAfterRecentSheetDismissed, flush: handleRecentSheetDismissed } =
    useRunAfterDismiss();

  const { schedule: runAfterAllPhrasesSheetDismissed, flush: handleAllPhrasesSheetDismissed } =
    useRunAfterDismiss();
  const openRaiseTarget = (phrase: PracticePhrase) => setEditRequest({ phrase, raisesTarget: true });

  const practiceDay = usePracticeDay();

  const stats = useMemo<PracticeStats>(
    () => calcStats(sessions, attempts, practiceDayToDate(practiceDay)),
    [sessions, attempts, practiceDay],
  );

  const todayMenu = useTodayMenu();
  const todayPick = useMemo(() => pickTodayPick(todayMenu), [todayMenu]);
  const entryToOpen = useMemo(() => todayPick ?? pickExtraEntry(todayMenu), [todayPick, todayMenu]);

  const handleDelete = useCallback(
    (id: string) => {
      deleteSession(id);
    },
    [deleteSession],
  );

  const handleSaveSession = useCallback(
    async (session: PracticeSession) => {
      await saveSession(session);
    },
    [saveSession],
  );

  const handleAddPressInRecentSheet = useCallback(() => {
    runAfterRecentSheetDismissed(() => setShowAddModal(true));
    setShowRecentSheet(false);
  }, [runAfterRecentSheetDismissed]);

  const handleShare = useCallback(async () => {
    const text = [
      "Guitar Lovers 練習記録",
      `今週の練習日数: ${stats.weeklyPracticeDays}/7日`,
      stats.streakDays > 0 ? `連続練習日数: ${stats.streakDays}日` : undefined,
    ]
      .filter((line): line is string => line !== undefined)
      .join("\n");

    try {
      await Share.share({ message: text, title: "練習記録をシェア" });
    } catch {
      // ignore
    }
  }, [stats]);

  const handleOpenToday = useCallback(() => {
    if (!entryToOpen) {
      setPracticeSubTab("practice");
      setAddVideoSheetOpen(true);
      router.push("/(tabs)/practice");
      return;
    }
    // すでに同じフレーズを練習中なら、completedReps/startedAtをリセットしないよう
    // startPhrasePracticeを呼ばずに練習タブへ戻るだけにする
    if (usePracticeStore.getState().activePhrasePractice?.phrase.id === entryToOpen.phrase.id) {
      router.push("/(tabs)/practice");
      return;
    }
    confirmSwitch(
      () => {
        startPhrasePractice(entryToOpen.phrase, entryToOpen.today.targetBeforeToday, entryToOpen.playbackRate);
        router.push("/(tabs)/practice");
      },
      undefined,
      { onRecordChosen: () => router.push("/(tabs)/practice") },
    );
  }, [
    entryToOpen,
    confirmSwitch,
    startPhrasePractice,
    setPracticeSubTab,
    setAddVideoSheetOpen,
    router,
  ]);

  const phraseKind =
    selectedPhraseKind ?? (inProgress.length === 0 && graduated.length > 0 ? "graduated" : "active");

  const segmentItems: SegmentedItem<PhraseKind>[] = [
    { value: "active", label: "上達中", suffix: `${inProgress.length}` },
    {
      value: "graduated",
      label: "卒業",
      suffix: `${graduated.length}`,
      suffixColor: semantic.graduated,
    },
  ];

  const activeCount = phraseKind === "active" ? inProgress.length : graduated.length;
  const { rows: listCap, moreCount: showMoreCount } =
    listAreaHeight !== undefined && rowHeight !== undefined
      ? fitListRows({
          availableHeight: listAreaHeight - LIST_CARD_PADDING * 2,
          rowHeight,
          moreHeight: showMoreHeight,
          total: activeCount,
          minRows: LIST_MIN_ROWS,
        })
      : legacyListRows(activeCount, LIST_UNMEASURED_MAX_ROWS);

  const handleListAreaLayout = (event: LayoutChangeEvent) => {
    setListAreaHeight(event.nativeEvent.layout.height);
  };
  const handleShowMoreLayout = (event: LayoutChangeEvent) => {
    setShowMoreHeight(event.nativeEvent.layout.height);
  };

  const status = readStatus(sessionsQuery, attemptsQuery, phrasesQuery);

  if (status !== "ready") {
    return (
      <ErrorBoundary>
        <ScreenFrame>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.headerTitle} maxFontSizeMultiplier={1.3}>
              進捗
            </Text>
            <IconButton
              name="settings"
              accessibilityLabel="設定を開く"
              onPress={() => router.push("/settings")}
            />
          </View>
          {status === "error" ? (
            <ReadErrorCard onRetry={() => refetchAll(sessionsQuery, attemptsQuery, phrasesQuery)} />
          ) : (
            <ProgressLoading />
          )}
        </ScreenFrame>
      </ErrorBoundary>
    );
  }

  const hasNoPhrases = inProgress.length === 0 && graduated.length === 0;
  const primaryButton = (
    <Button
      label={todayPick ? "今日の1本を開く" : entryToOpen ? "もう1本練習する" : "フレーズを追加する"}
      onPress={handleOpenToday}
      variant="primary"
      size="lg"
      icon={entryToOpen ? "play_arrow" : "add"}
      fullWidth
    />
  );

  return (
    <ErrorBoundary>
      <ScreenFrame>
        {/* ヘッダー */}
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.headerTitle} maxFontSizeMultiplier={1.3}>
            進捗
          </Text>
          <View style={styles.headerActions}>
            <IconButton
              name="history"
              accessibilityLabel={`最近の記録 ${sessions.length + attempts.length}件`}
              onPress={() => setShowRecentSheet(true)}
            />
            <IconButton
              name="share"
              accessibilityLabel="今週の記録をシェア"
              onPress={handleShare}
            />
            <IconButton
              name="settings"
              accessibilityLabel="設定を開く"
              onPress={() => router.push("/settings")}
            />
          </View>
        </View>

        {/* 今週のカード */}
        <Card elevation="low" padding={12}>
          <View style={styles.weekHeader}>
            <View
              accessible
              accessibilityLabel={`今週の練習日数 ${stats.weeklyPracticeDays}日（7日中）`}
            >
              <Text style={styles.weekLabel}>今週の練習日数</Text>
              <View style={styles.weekValueRow}>
                <Text style={styles.weekValue} maxFontSizeMultiplier={1.2}>
                  {stats.weeklyPracticeDays}
                </Text>
                <Text style={styles.weekValueSuffix} maxFontSizeMultiplier={1.2}>
                  / 7日
                </Text>
              </View>
            </View>
            {stats.streakDays > 0 ? (
              <View style={styles.streakBadge} accessible accessibilityLabel={`連続${stats.streakDays}日`}>
                <Icon name="bolt" size={14} color={semantic.streak} />
                <Text style={styles.streakText} maxFontSizeMultiplier={1.3}>
                  {stats.streakDays}日連続
                </Text>
              </View>
            ) : null}
          </View>
          <View style={styles.weekChart}>
            <WeekBarChart
              weeklyPracticedDays={stats.weeklyPracticedDays}
              todayIndex={stats.todayWeekIndex}
            />
          </View>
        </Card>

        {/* 上達中/卒業セグメント */}
        <SegmentedControl
          items={segmentItems}
          value={phraseKind}
          onChange={setSelectedPhraseKind}
          role="tab"
          accessibilityLabel="進捗の種類"
        />

        {/* フレーズ一覧。余った高さを測る領域の中で、カード自体は中身の高さにする */}
        <View testID="phrase-list-area" style={styles.listArea} onLayout={handleListAreaLayout}>
          <Card elevation="low" padding={LIST_CARD_PADDING}>
            {hasNoPhrases ? (
              <View style={styles.emptyState}>
                <View style={styles.emptyStateText}>
                  <Text style={styles.emptyStateTitle}>練習したいフレーズを登録しよう</Text>
                  <Text style={styles.emptyStateDescription}>
                    フレーズを保存すると、ここにBPMの推移が表示されます
                  </Text>
                </View>
                {primaryButton}
              </View>
            ) : phraseKind === "active" ? (
              <PhraseProgressList
                items={inProgress}
                onSelect={({ phrase }) => setHistoryPhraseId(phrase.id)}
                emptyReason="allGraduated"
                maxItems={listCap}
                onRowLayout={setRowHeight}
              />
            ) : (
              <GraduatedPhraseList
                items={graduated}
                onSelect={({ phrase }) => setHistoryPhraseId(phrase.id)}
                onRaiseTarget={openRaiseTarget}
                maxItems={listCap}
                onRowLayout={setRowHeight}
              />
            )}
            {showMoreCount > 0 ? (
              <View onLayout={handleShowMoreLayout}>
                <Button
                  label={`他${showMoreCount}本を見る`}
                  variant="ghost"
                  size="sm"
                  onPress={() => setShowAllPhrasesSheet(true)}
                  style={styles.showMoreButton}
                />
              </View>
            ) : null}
          </Card>
        </View>

        {/* 今日の1本 */}
        {hasNoPhrases ? null : (
          <View style={styles.bottomArea}>
            {primaryButton}
            {todayPick ? (
              <Text style={styles.bottomCaption} numberOfLines={1}>
                {todayPick.phrase.name}
              </Text>
            ) : null}
          </View>
        )}

        <RecentSessionsSheet
          visible={showRecentSheet}
          onClose={() => setShowRecentSheet(false)}
          sessions={sessions}
          attempts={attempts}
          phrases={phrases}
          onDelete={handleDelete}
          onAddPress={handleAddPressInRecentSheet}
          onDismissed={handleRecentSheetDismissed}
        />

        <AllPhrasesProgressSheet
          visible={showAllPhrasesSheet}
          onClose={() => setShowAllPhrasesSheet(false)}
          inProgress={inProgress}
          graduated={graduated}
          initialKind={phraseKind}
          onSelect={({ phrase }) => {
            runAfterAllPhrasesSheetDismissed(() => setHistoryPhraseId(phrase.id));
            setShowAllPhrasesSheet(false);
          }}
          onRaiseTarget={(phrase) => {
            runAfterAllPhrasesSheetDismissed(() => openRaiseTarget(phrase));
            setShowAllPhrasesSheet(false);
          }}
          onDismissed={handleAllPhrasesSheetDismissed}
        />

        {historySummary && (
          <PhraseHistorySheet
            visible
            onClose={() => setHistoryPhraseId(null)}
            summary={historySummary}
            attempts={attempts}
          />
        )}

        {editRequest && <PhraseEditSheet request={editRequest} onClose={() => setEditRequest(null)} />}

        <AddSessionModal
          visible={showAddModal}
          onClose={() => setShowAddModal(false)}
          onSave={handleSaveSession}
        />
      </ScreenFrame>
    </ErrorBoundary>
  );
}

/** 記録を読み込んでいる間の表示。今週のカード・セグメント・一覧・主ボタンと同じ配置で場所だけ確保する */
function ProgressLoading() {
  return (
    <>
      <Card elevation="low" padding={12}>
        <Text style={styles.weekLabel}>今週の練習日数</Text>
        <View style={styles.weekValuePlaceholder}>
          <ActivityIndicator color={colors.primary} />
        </View>
        <View style={styles.weekChart}>
          <WeekBarChartPlaceholder />
        </View>
      </Card>
      <SegmentedControl
        items={LOADING_SEGMENT_ITEMS}
        value="active"
        onChange={() => {}}
        role="tab"
        accessibilityLabel="進捗の種類"
      />
      <View style={styles.listArea}>
        <Card elevation="low" padding={LIST_CARD_PADDING}>
          <View
            testID="progress-loading"
            accessible
            accessibilityLabel="記録を読み込み中"
            style={styles.listLoading}
          >
            <ActivityIndicator color={colors.primary} />
          </View>
        </Card>
      </View>
      <View style={styles.primaryButtonPlaceholder} />
    </>
  );
}

const LOADING_SEGMENT_ITEMS: SegmentedItem<PhraseKind>[] = [
  { value: "active", label: "上達中" },
  { value: "graduated", label: "卒業" },
];

const styles = StyleSheet.create({
  header: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerTitle: {
    flex: 1,
    fontSize: 22,
    fontWeight: "800",
    color: colors.onSurface,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  weekHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  weekLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.onSurfaceVariant,
  },
  weekValueRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 4,
    marginTop: 4,
  },
  weekValue: {
    fontSize: 44,
    fontWeight: "800",
    lineHeight: 48,
    color: colors.primary,
    fontVariant: ["tabular-nums"],
  },
  weekValueSuffix: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.onSurfaceVariant,
    marginBottom: 6,
  },
  streakBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 9999,
    backgroundColor: colors.secondaryFixed,
  },
  streakText: {
    fontSize: 13,
    fontWeight: "800",
    color: semantic.streak,
    fontVariant: ["tabular-nums"],
  },
  weekValuePlaceholder: {
    height: 48,
    marginTop: 4,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  weekChart: {
    marginTop: 12,
  },
  listLoading: {
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonPlaceholder: {
    height: PRIMARY_BUTTON_HEIGHT,
  },
  listArea: {
    flex: 1,
  },
  showMoreButton: {
    alignSelf: "flex-start",
    paddingHorizontal: 0,
  },
  emptyState: {
    gap: 12,
  },
  emptyStateText: {
    gap: 4,
  },
  emptyStateTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: colors.onSurface,
  },
  emptyStateDescription: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.onSurfaceVariant,
  },
  bottomArea: {
    gap: 4,
  },
  bottomCaption: {
    textAlign: "center",
    fontSize: 13,
    color: colors.onSurfaceVariant,
  },
});
