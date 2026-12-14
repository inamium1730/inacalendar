import {
    ArrowLeft,
    Check,
    ChevronRight,
    GitMerge,
    LogIn,
    LogOut,
    Moon,
    Palette,
    RotateCcw,
    Settings,
    Sun,
    Users,
    X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME } from "../constants/theme-presets.ts";
import { useSlideDrawer } from "../hooks/use-slide-drawer.ts";
import { cn } from "../lib/cn.ts";
import type { MemberSchedule } from "../types/calendar.ts";
import type { ThemeConfig, UserProfile } from "../types/user.ts";

/** 左スライドインナビゲーションドロワーのProps */
export interface NavDrawerProps {
    isOpen: boolean;
    currentUser: UserProfile | null;
    isSupabaseEnabled: boolean;
    testUsers: readonly UserProfile[];
    members: readonly MemberSchedule[];
    profiles: Readonly<Record<string, UserProfile>>;
    filteredMemberIds: readonly string[];
    theme: ThemeConfig;
    onClose: () => void;
    onOpenMerge: () => void;
    onToggleFilterMember: (discordId: string) => void;
    onClearFilter: () => void;
    onLoginDiscord: () => void;
    onSelectTestUser: (discordId: string | null) => void;
    onLogout: () => void;
    onChangeTheme: (nextTheme: ThemeConfig) => void;
}

/**
 * 左端の3本線ボタンから左スライドインで開く、Materialデザインのナビゲーション＆設定ドロワー。
 */
export const NavDrawer = ({
    isOpen,
    currentUser,
    isSupabaseEnabled,
    testUsers,
    members,
    profiles,
    filteredMemberIds,
    theme,
    onClose,
    onOpenMerge,
    onToggleFilterMember,
    onClearFilter,
    onLoginDiscord,
    onSelectTestUser,
    onLogout,
    onChangeTheme,
}: NavDrawerProps) => {
    const panelRef = useRef<HTMLElement | null>(null);
    const { isRendered, isVisible } = useSlideDrawer(isOpen, panelRef);
    const [activeView, setActiveView] = useState<"menu" | "settings">("menu");
    const longPressTimerRef = useRef<number | null>(null);
    const didLongPressRef = useRef<boolean>(false);

    useEffect(() => {
        if (!isOpen) {
            const timerId = window.setTimeout(() => {
                setActiveView("menu");
            }, 180);
            return () => {
                window.clearTimeout(timerId);
            };
        }
        return undefined;
    }, [isOpen]);

    if (!isRendered) {
        return null;
    }

    const cancelLongPress = (): void => {
        if (longPressTimerRef.current !== null) {
            window.clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
        }
    };

    const handleMemberPointerDown = (discordId: string): void => {
        cancelLongPress();
        didLongPressRef.current = false;
        longPressTimerRef.current = window.setTimeout(() => {
            longPressTimerRef.current = null;
            didLongPressRef.current = true;
            onToggleFilterMember(discordId);
        }, 380);
    };

    const isLightActive = theme.surfaceTone === "light";
    const isDarkActive = theme.surfaceTone === "dark";

    return (
        <>
            <div
                aria-hidden="true"
                style={{
                    transitionTimingFunction: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",
                }}
                className={cn(
                    "fixed inset-0 z-50 bg-black/50 transition-opacity duration-[160ms]",
                    isVisible ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
                )}
                onClick={onClose}
                onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        onClose();
                    }
                }}
            />
            <aside
                ref={panelRef}
                aria-label="メニュー"
                onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        onClose();
                    }
                }}
                style={{
                    transitionTimingFunction: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",
                    transform: isVisible ? "translate3d(0, 0, 0)" : "translate3d(-100%, 0, 0)",
                    willChange: "transform",
                }}
                className="fixed inset-y-0 left-0 z-50 flex w-full max-w-sm flex-col rounded-r-2xl bg-[var(--surface-elevated)] p-4 text-[var(--text-primary)] transition-transform duration-[160ms]"
            >
                {activeView === "settings" ? (
                    <>
                        <div className="mb-3 flex items-center justify-between px-1 py-1">
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setActiveView("menu")}
                                    aria-label="メニューに戻る"
                                    className="flex h-9 w-9 items-center justify-center rounded-full bg-transparent text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--text-primary)]/10"
                                >
                                    <ArrowLeft className="h-5 w-5" />
                                </button>
                                <h2 className="text-base font-bold text-[var(--text-primary)]">
                                    設定
                                </h2>
                            </div>
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label="閉じる"
                                className="flex h-9 w-9 items-center justify-center rounded-full bg-transparent text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--text-primary)]/10"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="flex-1 space-y-3 overflow-y-auto pr-0.5">
                            <section className="rounded-2xl bg-[var(--day-cell-bg)] p-4">
                                <h3 className="mb-2.5 text-xs font-bold text-[var(--text-secondary)]">
                                    アカウント
                                </h3>
                                {!isSupabaseEnabled ? (
                                    <div className="space-y-2.5">
                                        <p className="text-xs text-[var(--text-secondary)]">
                                            テスト環境用アカウント切替
                                        </p>
                                        <select
                                            aria-label="テストユーザー切替"
                                            value={currentUser?.discordId ?? ""}
                                            onChange={(event) => {
                                                const value = event.target.value;
                                                onSelectTestUser(value || null);
                                            }}
                                            className="h-10 w-full rounded-xl bg-[var(--surface-muted)] px-3 text-xs font-semibold text-[var(--text-primary)] outline-none"
                                        >
                                            {testUsers.map((user) => (
                                                <option key={user.discordId} value={user.discordId}>
                                                    {user.displayName}
                                                </option>
                                            ))}
                                            <option value="">閲覧専用（未ログイン）</option>
                                        </select>
                                        {currentUser ? (
                                            <button
                                                type="button"
                                                onClick={() => onSelectTestUser(null)}
                                                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-[var(--surface-muted)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-opacity hover:opacity-80"
                                            >
                                                <LogOut className="h-3.5 w-3.5" />
                                                <span>ログアウト（閲覧専用へ）</span>
                                            </button>
                                        ) : null}
                                    </div>
                                ) : currentUser ? (
                                    <div className="flex items-center justify-between gap-3">
                                        <div className="flex min-w-0 items-center gap-2.5">
                                            {currentUser.avatarUrl ? (
                                                <img
                                                    src={currentUser.avatarUrl}
                                                    alt={currentUser.displayName}
                                                    className="h-9 w-9 shrink-0 rounded-full object-cover"
                                                />
                                            ) : (
                                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-color)] text-xs font-bold text-[var(--accent-text)]">
                                                    {currentUser.displayName.slice(0, 1)}
                                                </span>
                                            )}
                                            <div className="min-w-0">
                                                <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                                                    {currentUser.displayName}
                                                </p>
                                                <p className="text-[11px] text-[var(--text-secondary)]">
                                                    Discord連携済み
                                                </p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={onLogout}
                                            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[var(--surface-muted)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-opacity hover:opacity-80"
                                        >
                                            <LogOut className="h-3.5 w-3.5" />
                                            <span>ログアウト</span>
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={onLoginDiscord}
                                        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-color)] px-4 text-xs font-semibold text-[var(--accent-text)] transition-opacity hover:opacity-90"
                                    >
                                        <LogIn className="h-4 w-4" />
                                        <span>Discordでログイン</span>
                                    </button>
                                )}
                            </section>

                            <section className="rounded-2xl bg-[var(--day-cell-bg)] p-4">
                                <div className="mb-3 flex items-center gap-1.5">
                                    <Palette className="h-4 w-4 text-[var(--text-secondary)]" />
                                    <h3 className="text-xs font-bold text-[var(--text-secondary)]">
                                        テーマ
                                    </h3>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        aria-pressed={isLightActive}
                                        onClick={() => onChangeTheme(DEFAULT_LIGHT_THEME)}
                                        className={cn(
                                            "inline-flex h-10 items-center justify-center gap-1.5 rounded-full text-xs font-bold transition-colors",
                                            isLightActive
                                                ? "bg-[var(--text-primary)] text-[var(--day-cell-bg)]"
                                                : "bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                                        )}
                                    >
                                        <Sun className="h-4 w-4" />
                                        <span>ライト</span>
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={isDarkActive}
                                        onClick={() => onChangeTheme(DEFAULT_DARK_THEME)}
                                        className={cn(
                                            "inline-flex h-10 items-center justify-center gap-1.5 rounded-full text-xs font-bold transition-colors",
                                            isDarkActive
                                                ? "bg-[var(--text-primary)] text-[var(--day-cell-bg)]"
                                                : "bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                                        )}
                                    >
                                        <Moon className="h-4 w-4" />
                                        <span>ダーク</span>
                                    </button>
                                </div>
                            </section>
                        </div>
                    </>
                ) : (
                    <>
                        <div className="mb-3 flex items-center justify-between px-1 py-1">
                            <h2 className="text-base font-bold text-[var(--text-primary)]">
                                メニュー
                            </h2>
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label="閉じる"
                                className="flex h-9 w-9 items-center justify-center rounded-full bg-transparent text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--text-primary)]/10"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="flex-1 space-y-4 overflow-y-auto pr-0.5">
                            <div className="flex flex-col gap-[3px]">
                                <button
                                    type="button"
                                    onClick={() => {
                                        onClose();
                                        onOpenMerge();
                                    }}
                                    className="flex items-center justify-between rounded-[4px] rounded-t-2xl bg-[var(--day-cell-bg)] px-3.5 py-3 text-left text-sm font-semibold text-[var(--text-primary)] transition-opacity hover:opacity-85"
                                >
                                    <span className="flex items-center gap-2.5">
                                        <GitMerge className="h-4 w-4 text-[var(--text-secondary)]" />
                                        <span>マージ</span>
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setActiveView("settings")}
                                    className="flex items-center justify-between rounded-[4px] rounded-b-2xl bg-[var(--day-cell-bg)] px-3.5 py-3 text-left text-sm font-semibold text-[var(--text-primary)] transition-opacity hover:opacity-85"
                                >
                                    <span className="flex items-center gap-2.5">
                                        <Settings className="h-4 w-4 text-[var(--text-secondary)]" />
                                        <span>設定</span>
                                    </span>
                                    <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                                        <span className="max-w-24 truncate">
                                            {currentUser?.displayName ?? "閲覧専用"}
                                        </span>
                                        <ChevronRight className="h-4 w-4" />
                                    </span>
                                </button>
                            </div>

                            <div>
                                <div className="mb-2 flex items-center justify-between px-1">
                                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-secondary)]">
                                        <Users className="h-3.5 w-3.5" />
                                        <span>参加メンバー ({members.length})</span>
                                    </div>
                                    {filteredMemberIds.length > 0 ? (
                                        <button
                                            type="button"
                                            onClick={onClearFilter}
                                            className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]"
                                        >
                                            <RotateCcw className="h-3 w-3" />
                                            解除
                                        </button>
                                    ) : null}
                                </div>

                                {members.length === 0 ? (
                                    <div className="rounded-2xl bg-[var(--day-cell-bg)] p-4 text-center text-xs text-[var(--text-secondary)]">
                                        予定を登録したメンバーがここに表示されます。
                                    </div>
                                ) : (
                                    <div className="flex flex-col gap-[3px]">
                                        {members.map((member, index) => {
                                            const profile = profiles[member.discordId];
                                            const displayName =
                                                profile?.displayName ??
                                                `メンバー (${member.discordId.slice(-4)})`;
                                            const isSelected = filteredMemberIds.includes(
                                                member.discordId,
                                            );
                                            const isDimmed =
                                                filteredMemberIds.length > 0 && !isSelected;
                                            const isFirst = index === 0;
                                            const isLast = index === members.length - 1;

                                            return (
                                                <div
                                                    key={member.discordId}
                                                    onPointerDown={() =>
                                                        handleMemberPointerDown(member.discordId)
                                                    }
                                                    onPointerUp={cancelLongPress}
                                                    onPointerLeave={cancelLongPress}
                                                    onPointerCancel={cancelLongPress}
                                                    className={cn(
                                                        "flex cursor-pointer select-none items-center justify-between gap-2 rounded-[4px] bg-[var(--day-cell-bg)] p-3 transition-opacity",
                                                        isFirst ? "rounded-t-2xl" : "",
                                                        isLast ? "rounded-b-2xl" : "",
                                                        isSelected
                                                            ? "outline-2 -outline-offset-2 outline-[var(--accent-color)]"
                                                            : "",
                                                        isDimmed ? "opacity-45" : "opacity-100",
                                                    )}
                                                >
                                                    <div className="flex min-w-0 items-center gap-2.5">
                                                        {profile?.avatarUrl ? (
                                                            <img
                                                                src={profile.avatarUrl}
                                                                alt={displayName}
                                                                className="h-8 w-8 shrink-0 rounded-full object-cover"
                                                            />
                                                        ) : (
                                                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-xs font-bold text-[var(--text-primary)]">
                                                                {displayName.slice(0, 1)}
                                                            </span>
                                                        )}
                                                        <div className="min-w-0">
                                                            <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                                                                {displayName}
                                                            </p>
                                                            <p className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                                                                登録区間: {member.intervals.length}
                                                                件
                                                            </p>
                                                        </div>
                                                    </div>

                                                    <button
                                                        type="button"
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            if (didLongPressRef.current) {
                                                                didLongPressRef.current = false;
                                                                return;
                                                            }
                                                            onToggleFilterMember(member.discordId);
                                                        }}
                                                        aria-label={`${displayName}でフィルター`}
                                                        className={cn(
                                                            "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs transition-colors",
                                                            isSelected
                                                                ? "bg-[var(--accent-color)] text-[var(--accent-text)]"
                                                                : "bg-[var(--surface-muted)] text-[var(--text-secondary)]",
                                                        )}
                                                    >
                                                        <Check className="h-3.5 w-3.5" />
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>
                    </>
                )}
            </aside>
        </>
    );
};
