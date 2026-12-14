import { type CSSProperties, useCallback, useEffect, useMemo, useState } from "react";
import { AppHeader } from "./components/app-header.tsx";
import { BottomToastList } from "./components/bottom-toast.tsx";
import { MergeModal } from "./components/merge-modal.tsx";
import { MonthlyCalendar } from "./components/monthly-calendar.tsx";
import { NavDrawer } from "./components/nav-drawer.tsx";
import { PickupDrawer } from "./components/pickup-drawer.tsx";
import { ShareModal } from "./components/share-modal.tsx";
import { DATA_QUERY_KEY } from "./constants/protocol.ts";
import {
    DEFAULT_DARK_THEME,
    DEFAULT_LIGHT_THEME,
    THEME_STORAGE_KEY,
} from "./constants/theme-presets.ts";
import { useCalendarUrl } from "./hooks/use-calendar-url.ts";
import { useClipSelection } from "./hooks/use-clip-selection.ts";
import { AuthError } from "./lib/errors.ts";
import { extractPickupCandidates } from "./lib/schedule-analyzer.ts";
import {
    fetchUserProfilesByIds,
    isSupabaseConfigured,
    signInWithDiscord,
    signOutFromDiscord,
    subscribeAuthChanges,
    syncCurrentUserProfile,
} from "./lib/supabase-client.ts";
import {
    applyIntervalToList,
    ceilToQuarterHour,
    getLocalDayStartMs,
    normalizeMarkups,
    removeRangeFromIntervals,
    removeRangeFromMarkups,
    snapToQuarterHour,
} from "./lib/time-utils.ts";
import type {
    CalendarData,
    IntervalKind,
    PickupCandidate,
    TimeInterval,
    ToastMessage,
} from "./types/calendar.ts";
import type { ThemeConfig, UserProfile } from "./types/user.ts";

const getSystemDefaultTheme = (): ThemeConfig => {
    const isPrefersDark =
        typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
    return isPrefersDark ? DEFAULT_DARK_THEME : DEFAULT_LIGHT_THEME;
};

const loadStoredTheme = (): ThemeConfig => {
    try {
        const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
        if (!raw) {
            return getSystemDefaultTheme();
        }
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== "object" || parsed === null) {
            return getSystemDefaultTheme();
        }
        const id: unknown = Reflect.get(parsed, "id");
        const name: unknown = Reflect.get(parsed, "name");
        const mode: unknown = Reflect.get(parsed, "mode");
        const surfaceTone: unknown = Reflect.get(parsed, "surfaceTone");
        const colors: unknown = Reflect.get(parsed, "colors");
        const angleDeg: unknown = Reflect.get(parsed, "angleDeg");
        const accentColor: unknown = Reflect.get(parsed, "accentColor");

        if (
            typeof id === "string" &&
            typeof name === "string" &&
            (mode === "solid" || mode === "gradient") &&
            (surfaceTone === "light" || surfaceTone === "dark") &&
            Array.isArray(colors) &&
            colors.every((item): item is string => typeof item === "string") &&
            colors.length > 0 &&
            typeof angleDeg === "number" &&
            typeof accentColor === "string"
        ) {
            return { id, name, mode, surfaceTone, colors, angleDeg, accentColor };
        }
        return getSystemDefaultTheme();
    } catch {
        return getSystemDefaultTheme();
    }
};

const LOCAL_TEST_USERS: readonly UserProfile[] = [
    {
        discordId: "900000000000000001",
        displayName: "テストユーザーA",
        avatarUrl: null,
        updatedAt: "2026-12-14T00:00:00.000Z",
    },
    {
        discordId: "900000000000000002",
        displayName: "テストユーザーB",
        avatarUrl: null,
        updatedAt: "2026-12-14T00:00:00.000Z",
    },
    {
        discordId: "900000000000000003",
        displayName: "テストユーザーC",
        avatarUrl: null,
        updatedAt: "2026-12-14T00:00:00.000Z",
    },
];

const createInitialProfiles = (isSupabaseEnabled: boolean): Record<string, UserProfile> => {
    if (isSupabaseEnabled) {
        return {};
    }
    const map: Record<string, UserProfile> = {};
    for (const user of LOCAL_TEST_USERS) {
        map[user.discordId] = user;
    }
    return map;
};

const isLightAccentColor = (hex: string): boolean => {
    const normalized = hex.replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
        return false;
    }
    const r = Number.parseInt(normalized.slice(0, 2), 16);
    const g = Number.parseInt(normalized.slice(2, 4), 16);
    const b = Number.parseInt(normalized.slice(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.65;
};

const buildThemeVariables = (theme: ThemeConfig): CSSProperties => {
    const background =
        theme.mode === "solid" || theme.colors.length < 2
            ? (theme.colors[0] ?? "#1b1c1f")
            : `linear-gradient(${theme.angleDeg}deg, ${theme.colors.join(", ")})`;

    const isDark = theme.surfaceTone === "dark";
    const styleValues: Record<string, string> = {
        background,
        "--surface-base": isDark ? "rgba(27, 28, 31, 0.96)" : "rgba(241, 243, 244, 0.94)",
        "--surface-elevated": isDark ? "rgba(27, 28, 31, 0.98)" : "rgba(248, 249, 250, 0.96)",
        "--surface-muted": isDark ? "rgba(38, 40, 44, 0.96)" : "rgba(232, 234, 237, 0.94)",
        "--surface-border": isDark ? "rgba(255, 255, 255, 0.10)" : "rgba(15, 23, 42, 0.14)",
        "--day-cell-bg": isDark ? "#101113" : "#ffffff",
        "--text-primary": isDark ? "#f1f3f4" : "#0f172a",
        "--text-secondary": isDark ? "#9aa0a6" : "#475569",
        "--accent-color": theme.accentColor,
        "--accent-text": isLightAccentColor(theme.accentColor) ? "#000000" : "#ffffff",
        "--day-holiday-text": isDark ? "#f87171" : "#e11d48",
        "--day-saturday-text": isDark ? "#60a5fa" : "#0284c7",
    };
    return styleValues;
};

/**
 * アプリケーションルートコンポーネント。全体状態・認証境界・エラー通知を統括する。
 */
export const App = () => {
    const [nowMs, setNowMs] = useState<number>(() => Date.now());
    const todayStartMs = useMemo(() => getLocalDayStartMs(nowMs), [nowMs]);

    const [toasts, setToasts] = useState<ToastMessage[]>([]);
    const pushToast = useCallback((kind: ToastMessage["kind"], text: string): void => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
        window.setTimeout(() => {
            setToasts((prev) => prev.filter((item) => item.id !== id));
        }, 10_000);
    }, []);

    const handleCodecError = useCallback(
        (message: string): void => {
            pushToast("error", message);
        },
        [pushToast],
    );

    const { calendar, encodedData, isDecoding, updateCalendar, replaceCalendar } =
        useCalendarUrl(handleCodecError);

    const isSupabaseEnabled = isSupabaseConfigured();
    const [theme, setTheme] = useState<ThemeConfig>(loadStoredTheme);
    const [monthCount, setMonthCount] = useState<number>(6);
    const [currentUser, setCurrentUser] = useState<UserProfile | null>(() =>
        isSupabaseEnabled ? null : (LOCAL_TEST_USERS[0] ?? null),
    );
    const [profiles, setProfiles] = useState<Record<string, UserProfile>>(() =>
        createInitialProfiles(isSupabaseEnabled),
    );
    const [filteredMemberIds, setFilteredMemberIds] = useState<string[]>([]);

    const [isNavOpen, setIsNavOpen] = useState<boolean>(false);
    const [isMergeOpen, setIsMergeOpen] = useState<boolean>(false);
    const [isPickupOpen, setIsPickupOpen] = useState<boolean>(false);
    const [isShareOpen, setIsShareOpen] = useState<boolean>(false);

    const canEdit = currentUser !== null;

    useEffect(() => {
        const intervalId = window.setInterval(() => {
            setNowMs(Date.now());
        }, 60_000);
        return () => {
            window.clearInterval(intervalId);
        };
    }, []);

    useEffect(() => {
        try {
            window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
        } catch {
            // ストレージ書き込み不可時はスキップする
        }
    }, [theme]);

    const loadAuthSession = useCallback(async (): Promise<void> => {
        try {
            const profile = await syncCurrentUserProfile();
            setCurrentUser(profile);
            if (profile) {
                setProfiles((prev) => ({ ...prev, [profile.discordId]: profile }));
            }
        } catch (error) {
            const message =
                error instanceof AuthError ? error.message : "認証情報の取得に失敗しました。";
            pushToast("error", message);
        }
    }, [pushToast]);

    useEffect(() => {
        if (!isSupabaseEnabled) {
            return;
        }
        void loadAuthSession();
        return subscribeAuthChanges(() => {
            void loadAuthSession();
        });
    }, [isSupabaseEnabled, loadAuthSession]);

    useEffect(() => {
        const missingIds = calendar.members
            .map((member) => member.discordId)
            .filter((id) => !profiles[id]);

        if (!isSupabaseEnabled || missingIds.length === 0) {
            return;
        }

        let isCancelled = false;
        void fetchUserProfilesByIds(missingIds)
            .then((fetched) => {
                if (isCancelled) {
                    return;
                }
                setProfiles((prev) => ({ ...prev, ...fetched }));
            })
            .catch((error: unknown) => {
                if (isCancelled) {
                    return;
                }
                if (error instanceof AuthError) {
                    pushToast("error", error.message);
                }
            });

        return () => {
            isCancelled = true;
        };
    }, [calendar.members, isSupabaseEnabled, profiles, pushToast]);

    const handleBlockedEdit = useCallback((): void => {
        pushToast("info", "予定を入力するにはDiscordログインが必要です。");
    }, [pushToast]);

    const {
        selectionRanges,
        activeRangeId,
        isSelectionMode,
        selectedDayCount,
        zoomDragState,
        selectDay,
        toggleDay,
        startDayLongPress,
        updateDayLongPressMove,
        cancelDayLongPress,
        consumeSuppressedClick,
        startHandleDrag,
        clearSelection,
    } = useClipSelection({
        canEdit,
        todayStartMs,
        nowMs,
        onBlockedAction: handleBlockedEdit,
    });

    const handleCancelSelection = useCallback((): void => {
        clearSelection();
    }, [clearSelection]);

    const collectSelectedRanges = useCallback((): Array<{ startMs: number; endMs: number }> => {
        const minFutureMs = ceilToQuarterHour(nowMs);
        return selectionRanges
            .map((range) => {
                const startMs = Math.max(snapToQuarterHour(range.startMs), minFutureMs);
                const endMs = snapToQuarterHour(range.endMs);
                return { startMs, endMs };
            })
            .filter((range) => range.endMs > range.startMs);
    }, [nowMs, selectionRanges]);

    const handleApplySchedule = useCallback(
        (kind: IntervalKind): void => {
            if (!currentUser) {
                handleBlockedEdit();
                return;
            }
            const ranges = collectSelectedRanges();
            if (ranges.length === 0) {
                return;
            }

            try {
                updateCalendar((prev) => {
                    const existingMember = prev.members.find(
                        (member) => member.discordId === currentUser.discordId,
                    );
                    let nextIntervals: TimeInterval[] = existingMember
                        ? [...existingMember.intervals]
                        : [];

                    for (const range of ranges) {
                        nextIntervals = applyIntervalToList(nextIntervals, {
                            type: kind,
                            startMs: range.startMs,
                            endMs: range.endMs,
                        });
                    }

                    const otherMembers = prev.members.filter(
                        (member) => member.discordId !== currentUser.discordId,
                    );
                    const nextMembers =
                        nextIntervals.length > 0
                            ? [
                                  ...otherMembers,
                                  { discordId: currentUser.discordId, intervals: nextIntervals },
                              ]
                            : otherMembers;

                    return { ...prev, members: nextMembers };
                });

                handleCancelSelection();
                pushToast(
                    "success",
                    kind === "available"
                        ? "「空いてる」予定を登録しました。"
                        : "「空いてない」予定を登録しました。",
                );
            } catch (error) {
                pushToast(
                    "error",
                    error instanceof Error ? error.message : "予定の更新に失敗しました。",
                );
            }
        },
        [
            collectSelectedRanges,
            currentUser,
            handleBlockedEdit,
            handleCancelSelection,
            pushToast,
            updateCalendar,
        ],
    );

    const handleApplyMarkup = useCallback((): void => {
        if (!currentUser) {
            handleBlockedEdit();
            return;
        }
        const ranges = collectSelectedRanges();
        if (ranges.length === 0) {
            return;
        }

        updateCalendar((prev) => ({
            ...prev,
            markups: normalizeMarkups([...prev.markups, ...ranges]),
        }));
        handleCancelSelection();
        pushToast("success", "確定マークアップを追加しました。");
    }, [
        collectSelectedRanges,
        currentUser,
        handleBlockedEdit,
        handleCancelSelection,
        pushToast,
        updateCalendar,
    ]);

    const handleClearRangeSchedule = useCallback((): void => {
        if (!currentUser) {
            handleBlockedEdit();
            return;
        }
        const ranges = collectSelectedRanges();
        if (ranges.length === 0) {
            return;
        }

        updateCalendar((prev) => {
            const nextMembers = prev.members
                .map((member) => {
                    if (member.discordId !== currentUser.discordId) {
                        return member;
                    }
                    let trimmed = [...member.intervals];
                    for (const range of ranges) {
                        trimmed = removeRangeFromIntervals(trimmed, range.startMs, range.endMs);
                    }
                    return { ...member, intervals: trimmed };
                })
                .filter((member) => member.intervals.length > 0);

            let nextMarkups = [...prev.markups];
            for (const range of ranges) {
                nextMarkups = removeRangeFromMarkups(nextMarkups, range.startMs, range.endMs);
            }

            return { ...prev, members: nextMembers, markups: nextMarkups };
        });

        handleCancelSelection();
        pushToast("info", "選択範囲の自分の予定とマークアップを消去しました。");
    }, [
        collectSelectedRanges,
        currentUser,
        handleBlockedEdit,
        handleCancelSelection,
        pushToast,
        updateCalendar,
    ]);

    const handleLoginDiscord = async (): Promise<void> => {
        try {
            await signInWithDiscord();
        } catch (error) {
            const message =
                error instanceof AuthError ? error.message : "ログインを開始できませんでした。";
            pushToast("error", message);
        }
    };

    const handleSelectTestUser = (discordId: string | null): void => {
        if (!discordId) {
            setCurrentUser(null);
            handleCancelSelection();
            pushToast("info", "閲覧専用モードに切り替えました。");
            return;
        }
        const matched = LOCAL_TEST_USERS.find((user) => user.discordId === discordId) ?? null;
        if (matched) {
            setCurrentUser(matched);
            setProfiles((prev) => ({ ...prev, [matched.discordId]: matched }));
            pushToast("info", `${matched.displayName} に切り替えました。`);
        }
    };

    const handleLogout = async (): Promise<void> => {
        try {
            await signOutFromDiscord();
            setCurrentUser(null);
            handleCancelSelection();
            pushToast("info", "ログアウトしました。");
        } catch (error) {
            const message =
                error instanceof AuthError ? error.message : "ログアウトに失敗しました。";
            pushToast("error", message);
        }
    };

    const handleToggleFilterMember = (discordId: string): void => {
        setFilteredMemberIds((prev) =>
            prev.includes(discordId) ? prev.filter((id) => id !== discordId) : [...prev, discordId],
        );
    };

    const pickupCandidates = useMemo(
        () => extractPickupCandidates(calendar, filteredMemberIds, nowMs),
        [calendar, filteredMemberIds, nowMs],
    );

    const handleToggleCandidateMarkup = (candidate: PickupCandidate): void => {
        if (!currentUser) {
            handleBlockedEdit();
            return;
        }
        const isAlreadyMarked = calendar.markups.some(
            (markup) => markup.startMs <= candidate.startMs && markup.endMs >= candidate.endMs,
        );
        updateCalendar((prev) => ({
            ...prev,
            markups: isAlreadyMarked
                ? removeRangeFromMarkups(prev.markups, candidate.startMs, candidate.endMs)
                : normalizeMarkups([
                      ...prev.markups,
                      { startMs: candidate.startMs, endMs: candidate.endMs },
                  ]),
        }));
        pushToast(
            "success",
            isAlreadyMarked
                ? "確定マークアップを解除しました。"
                : "確定マークアップを登録しました。",
        );
    };

    const handleJumpToDay = (dayStartMs: number): void => {
        const element = document.querySelector(`[data-day-ms="${dayStartMs}"]`);
        if (element instanceof HTMLElement) {
            element.scrollIntoView({ behavior: "smooth", block: "center" });
            return;
        }
        const monthsDiff =
            (new Date(dayStartMs).getFullYear() - new Date(todayStartMs).getFullYear()) * 12 +
            (new Date(dayStartMs).getMonth() - new Date(todayStartMs).getMonth());
        if (monthsDiff >= monthCount) {
            setMonthCount(monthsDiff + 2);
        }
    };

    const shareUrl = useMemo(() => {
        const base = `${window.location.origin}${window.location.pathname}`;
        return encodedData ? `${base}?${DATA_QUERY_KEY}=${encodedData}` : base;
    }, [encodedData]);

    return (
        <div
            style={buildThemeVariables(theme)}
            className="min-h-screen text-[var(--text-primary)] transition-colors"
        >
            <AppHeader
                title={calendar.title}
                isSelectionMode={isSelectionMode}
                selectedDayCount={selectedDayCount}
                onTitleCommit={(nextTitle) =>
                    updateCalendar((prev) => ({ ...prev, title: nextTitle }))
                }
                onOpenMenu={() => setIsNavOpen(true)}
                onOpenPickup={() => setIsPickupOpen(true)}
                onOpenShare={() => setIsShareOpen(true)}
                onCancelSelection={handleCancelSelection}
            />

            {isDecoding ? (
                <div className="mx-auto mt-3 max-w-6xl px-3 sm:px-5">
                    <div className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-base)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)]">
                        共有データを復元しています...
                    </div>
                </div>
            ) : null}

            <MonthlyCalendar
                calendar={calendar}
                profiles={profiles}
                filteredMemberIds={filteredMemberIds}
                monthCount={monthCount}
                todayStartMs={todayStartMs}
                nowMs={nowMs}
                canEdit={canEdit}
                selectionRanges={selectionRanges}
                activeRangeId={activeRangeId}
                zoomDragState={zoomDragState}
                onLoadMoreMonths={() => setMonthCount((prev) => prev + 3)}
                onSelectDay={selectDay}
                onToggleDay={toggleDay}
                onStartLongPress={startDayLongPress}
                onMoveLongPress={updateDayLongPressMove}
                onCancelLongPress={cancelDayLongPress}
                onConsumeSuppressedClick={consumeSuppressedClick}
                onStartHandleDrag={startHandleDrag}
                onApplySchedule={handleApplySchedule}
                onApplyMarkup={handleApplyMarkup}
                onClearRangeSchedule={handleClearRangeSchedule}
            />

            <NavDrawer
                isOpen={isNavOpen}
                currentUser={currentUser}
                isSupabaseEnabled={isSupabaseEnabled}
                testUsers={LOCAL_TEST_USERS}
                members={calendar.members}
                profiles={profiles}
                filteredMemberIds={filteredMemberIds}
                theme={theme}
                onClose={() => setIsNavOpen(false)}
                onOpenMerge={() => setIsMergeOpen(true)}
                onToggleFilterMember={handleToggleFilterMember}
                onClearFilter={() => setFilteredMemberIds([])}
                onLoginDiscord={() => void handleLoginDiscord()}
                onSelectTestUser={handleSelectTestUser}
                onLogout={() => void handleLogout()}
                onChangeTheme={setTheme}
            />

            <MergeModal
                isOpen={isMergeOpen}
                currentCalendar={calendar}
                profiles={profiles}
                onClose={() => setIsMergeOpen(false)}
                onMergeSuccess={(nextCalendar: CalendarData, summary: string) => {
                    replaceCalendar(nextCalendar);
                    pushToast("success", summary);
                }}
                onNotifyError={(msg) => pushToast("error", msg)}
            />

            <PickupDrawer
                isOpen={isPickupOpen}
                candidates={pickupCandidates}
                markups={calendar.markups}
                canEdit={canEdit}
                onClose={() => setIsPickupOpen(false)}
                onJumpToDay={handleJumpToDay}
                onToggleMarkup={handleToggleCandidateMarkup}
            />

            <ShareModal
                isOpen={isShareOpen}
                calendarTitle={calendar.title}
                shareUrl={shareUrl}
                onClose={() => setIsShareOpen(false)}
                onNotifySuccess={(msg) => pushToast("success", msg)}
                onNotifyError={(msg) => pushToast("error", msg)}
            />

            <BottomToastList
                toasts={toasts}
                onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
            />
        </div>
    );
};
