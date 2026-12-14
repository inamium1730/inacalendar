import { Bell, Check, Flame, RotateCcw, Users, X } from "lucide-react";
import { useRef } from "react";
import { cn } from "../lib/cn.ts";
import type { MemberSchedule } from "../types/calendar.ts";
import type { NotificationReminder, UserProfile } from "../types/user.ts";

/** メンバーリストドロワーのProps */
export interface MemberDrawerProps {
    isOpen: boolean;
    members: readonly MemberSchedule[];
    profiles: Readonly<Record<string, UserProfile>>;
    filteredMemberIds: readonly string[];
    reminder: NotificationReminder;
    markupCount: number;
    onClose: () => void;
    onToggleFilterMember: (discordId: string) => void;
    onClearFilter: () => void;
    onOpenHeatmap: () => void;
    onChangeReminder: (next: NotificationReminder) => void;
}

/**
 * 右端アイコンから開くメンバー一覧ドロワー。メンバー長押しで複数人フィルターを切り替えられる。
 */
export const MemberDrawer = ({
    isOpen,
    members,
    profiles,
    filteredMemberIds,
    reminder,
    markupCount,
    onClose,
    onToggleFilterMember,
    onClearFilter,
    onOpenHeatmap,
    onChangeReminder,
}: MemberDrawerProps) => {
    const longPressTimerRef = useRef<number | null>(null);
    const didLongPressRef = useRef<boolean>(false);

    if (!isOpen) {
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

    return (
        <div
            className="fixed inset-0 z-40 flex justify-end bg-black/45 backdrop-blur-sm"
            onClick={onClose}
            onKeyDown={(event) => {
                if (event.key === "Escape") {
                    onClose();
                }
            }}
        >
            <aside
                className="flex h-full w-full max-w-sm flex-col border-l border-[var(--surface-border)] bg-[var(--surface-elevated)] p-4"
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
            >
                <div className="mb-3 flex items-center justify-between border-b border-[var(--surface-border)] pb-3">
                    <div className="flex items-center gap-2">
                        <Users className="h-5 w-5 text-[var(--accent-color)]" />
                        <div>
                            <h2 className="text-sm font-bold text-[var(--text-primary)]">
                                参加メンバー ({members.length})
                            </h2>
                            <p className="text-[11px] text-[var(--text-secondary)]">
                                ユーザー長押しで表示フィルター切替
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="閉じる"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--surface-border)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                <div className="mb-3 flex items-center gap-2">
                    <button
                        type="button"
                        onClick={onOpenHeatmap}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--accent-color)] bg-[var(--accent-color)] px-3 py-2 text-xs font-semibold text-[var(--accent-text)] transition-opacity hover:opacity-90"
                    >
                        <Flame className="h-4 w-4" />
                        ヒートマップを開く
                    </button>
                    {filteredMemberIds.length > 0 ? (
                        <button
                            type="button"
                            onClick={onClearFilter}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-muted)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]"
                        >
                            <RotateCcw className="h-3.5 w-3.5" />
                            解除
                        </button>
                    ) : null}
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                    {members.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[var(--surface-border)] bg-[var(--surface-base)] p-4 text-center text-xs text-[var(--text-secondary)]">
                            まだ予定が登録されているメンバーはいません。日付を長押しして予定を入力できます。
                        </div>
                    ) : (
                        members.map((member) => {
                            const profile = profiles[member.discordId];
                            const displayName =
                                profile?.displayName ?? `メンバー (${member.discordId.slice(-4)})`;
                            const isSelected = filteredMemberIds.includes(member.discordId);
                            const isDimmed = filteredMemberIds.length > 0 && !isSelected;

                            return (
                                <div
                                    key={member.discordId}
                                    onPointerDown={() => handleMemberPointerDown(member.discordId)}
                                    onPointerUp={cancelLongPress}
                                    onPointerLeave={cancelLongPress}
                                    onPointerCancel={cancelLongPress}
                                    className={cn(
                                        "flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-2.5 transition-opacity select-none",
                                        isSelected
                                            ? "border-[var(--accent-color)] bg-[var(--accent-color)]/15"
                                            : "border-[var(--surface-border)] bg-[var(--surface-base)]",
                                        isDimmed ? "opacity-45" : "opacity-100",
                                    )}
                                >
                                    <div className="flex min-w-0 items-center gap-2.5">
                                        {profile?.avatarUrl ? (
                                            <img
                                                src={profile.avatarUrl}
                                                alt={displayName}
                                                className="h-9 w-9 shrink-0 rounded-full border border-[var(--surface-border)] object-cover"
                                            />
                                        ) : (
                                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--surface-border)] bg-[var(--surface-muted)] text-xs font-bold text-[var(--text-primary)]">
                                                {displayName.slice(0, 1)}
                                            </span>
                                        )}
                                        <div className="min-w-0">
                                            <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                                {displayName}
                                            </p>
                                            <p className="text-[11px] text-[var(--text-secondary)]">
                                                登録区間: {member.intervals.length}件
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
                                            "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-xs",
                                            isSelected
                                                ? "border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-text)]"
                                                : "border-[var(--surface-border)] bg-[var(--surface-muted)] text-[var(--text-secondary)]",
                                        )}
                                    >
                                        <Check className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            );
                        })
                    )}
                </div>

                <div className="mt-4 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-base)] p-3">
                    <div className="mb-2 flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                            <Bell className="h-4 w-4 text-[var(--accent-color)]" />
                            <span>確定予定のブラウザ通知</span>
                        </div>
                        <button
                            type="button"
                            onClick={() =>
                                onChangeReminder({
                                    ...reminder,
                                    isEnabled: !reminder.isEnabled,
                                })
                            }
                            className={cn(
                                "rounded-md border px-2 py-0.5 text-[11px] font-semibold",
                                reminder.isEnabled
                                    ? "border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-text)]"
                                    : "border-[var(--surface-border)] bg-[var(--surface-muted)] text-[var(--text-secondary)]",
                            )}
                        >
                            {reminder.isEnabled ? "ON" : "OFF"}
                        </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[var(--text-secondary)]">
                            通知タイミング（確定 {markupCount}件）
                        </span>
                        <select
                            value={reminder.leadMinutes}
                            onChange={(event) => {
                                const parsed = Number(event.target.value);
                                const leadMinutes =
                                    parsed === 0 || parsed === 15 || parsed === 30 || parsed === 60
                                        ? parsed
                                        : 15;
                                onChangeReminder({ ...reminder, leadMinutes });
                            }}
                            className="rounded-lg border border-[var(--surface-border)] bg-[var(--surface-muted)] px-2 py-1 text-xs text-[var(--text-primary)] outline-none"
                        >
                            <option value={0}>開始時刻ちょうど</option>
                            <option value={15}>15分前</option>
                            <option value={30}>30分前</option>
                            <option value={60}>1時間前</option>
                        </select>
                    </div>
                </div>
            </aside>
        </div>
    );
};
