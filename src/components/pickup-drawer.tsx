import { Pin, X } from "lucide-react";
import { useRef } from "react";
import { useSlideDrawer } from "../hooks/use-slide-drawer.ts";
import { cn } from "../lib/cn.ts";
import { getJapaneseHolidayByMs } from "../lib/japanese-holidays.ts";
import { formatDateTimeRange, getLocalDayStartMs } from "../lib/time-utils.ts";
import type { MarkupInterval, PickupCandidate } from "../types/calendar.ts";

/** 集まれる日候補ドロワーのProps */
export interface PickupDrawerProps {
    isOpen: boolean;
    candidates: readonly PickupCandidate[];
    markups: readonly MarkupInterval[];
    canEdit: boolean;
    onClose: () => void;
    onJumpToDay: (dayStartMs: number) => void;
    onToggleMarkup: (candidate: PickupCandidate) => void;
}

const isCandidateMarked = (
    candidate: PickupCandidate,
    markups: readonly MarkupInterval[],
): boolean => {
    return markups.some(
        (markup) => markup.startMs <= candidate.startMs && markup.endMs >= candidate.endMs,
    );
};

/**
 * 4芒星アイコンから右スライドインで開閉する、Materialデザインの全員一致候補日一覧メニュー。
 */
export const PickupDrawer = ({
    isOpen,
    candidates,
    markups,
    canEdit,
    onClose,
    onJumpToDay,
    onToggleMarkup,
}: PickupDrawerProps) => {
    const panelRef = useRef<HTMLElement | null>(null);
    const { isRendered, isVisible } = useSlideDrawer(isOpen, panelRef);

    if (!isRendered) {
        return null;
    }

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
                aria-label="全員が集まれる日"
                onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        onClose();
                    }
                }}
                style={{
                    transitionTimingFunction: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",
                    transform: isVisible ? "translate3d(0, 0, 0)" : "translate3d(100%, 0, 0)",
                    willChange: "transform",
                }}
                className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col rounded-l-2xl bg-[var(--surface-elevated)] p-4 text-[var(--text-primary)] transition-transform duration-[160ms]"
            >
                <div className="mb-3 flex items-center justify-between px-1 py-1">
                    <div className="flex items-center gap-2">
                        <svg
                            aria-hidden="true"
                            viewBox="0 0 24 24"
                            className="h-5 w-5 fill-current text-[var(--text-primary)]"
                        >
                            <path d="M12 2L14.6 9.4L22 12L14.6 14.6L12 22L9.4 14.6L2 12L9.4 9.4Z" />
                        </svg>
                        <h2 className="text-base font-bold text-[var(--text-primary)]">
                            全員が集まれる日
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

                {candidates.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center px-4 text-center">
                        <p className="text-sm font-medium text-[var(--text-secondary)]">
                            全員が集まれる候補日はまだありません。
                        </p>
                    </div>
                ) : (
                    <div className="flex-1 overflow-y-auto">
                        <div className="flex flex-col gap-[3px]">
                            {candidates.map((candidate, index) => {
                                const isMarked = isCandidateMarked(candidate, markups);
                                const dayStart = getLocalDayStartMs(candidate.startMs);
                                const weekday = new Date(dayStart).getDay();
                                const holidayName = getJapaneseHolidayByMs(dayStart);
                                const isHolidayOrSunday = weekday === 0 || holidayName !== null;
                                const isSaturday = weekday === 6 && !isHolidayOrSunday;
                                const isFirst = index === 0;
                                const isLast = index === candidates.length - 1;
                                const cardRadiusClass = cn(
                                    "rounded-[4px]",
                                    isFirst ? "rounded-t-2xl" : "",
                                    isLast ? "rounded-b-2xl" : "",
                                );

                                return (
                                    <div
                                        key={`${candidate.startMs}-${candidate.endMs}`}
                                        className={cn(
                                            "flex items-center justify-between gap-2 bg-[var(--day-cell-bg)] p-3 transition-colors duration-150",
                                            cardRadiusClass,
                                            isMarked
                                                ? "outline-2 -outline-offset-2 outline-[var(--accent-color)]"
                                                : "",
                                        )}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onJumpToDay(dayStart);
                                                onClose();
                                            }}
                                            className="min-w-0 flex-1 text-left"
                                        >
                                            <p
                                                className={cn(
                                                    "truncate text-sm font-bold tabular-nums",
                                                    isHolidayOrSunday
                                                        ? "text-[var(--day-holiday-text)]"
                                                        : isSaturday
                                                          ? "text-[var(--day-saturday-text)]"
                                                          : "text-[var(--text-primary)]",
                                                )}
                                            >
                                                {formatDateTimeRange(
                                                    candidate.startMs,
                                                    candidate.endMs,
                                                )}
                                            </p>
                                            {holidayName ? (
                                                <p className="mt-0.5 truncate text-[11px] font-medium text-[var(--day-holiday-text)]">
                                                    {holidayName}
                                                </p>
                                            ) : null}
                                        </button>

                                        {canEdit ? (
                                            <button
                                                type="button"
                                                onClick={() => onToggleMarkup(candidate)}
                                                aria-label={
                                                    isMarked
                                                        ? "確定マークアップを解除"
                                                        : "この日時を確定マークアップに登録"
                                                }
                                                className={cn(
                                                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-150",
                                                    isMarked
                                                        ? "bg-[var(--accent-color)] text-[var(--accent-text)]"
                                                        : "bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                                                )}
                                            >
                                                <Pin className="h-4 w-4" />
                                            </button>
                                        ) : null}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </aside>
        </>
    );
};
