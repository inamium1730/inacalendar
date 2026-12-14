import { Pin, Sparkles } from "lucide-react";
import { formatDateTimeRange, getLocalDayStartMs } from "../lib/time-utils.ts";
import type { MarkupInterval, PickupCandidate } from "../types/calendar.ts";

/** 集まれる日時の自動ピックアップバナーのProps */
export interface PickupBannerProps {
    candidates: readonly PickupCandidate[];
    markups: readonly MarkupInterval[];
    canEdit: boolean;
    hasActiveFilter: boolean;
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
 * 対象メンバー全員が空いている候補日時を自動抽出して表示するバナー。
 */
export const PickupBanner = ({
    candidates,
    markups,
    canEdit,
    hasActiveFilter,
    onJumpToDay,
    onToggleMarkup,
}: PickupBannerProps) => {
    if (candidates.length === 0) {
        return null;
    }

    const visibleCandidates = candidates.slice(0, 8);

    return (
        <section className="mx-auto mt-3 max-w-6xl px-3 sm:px-5">
            <div className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-base)] p-3 backdrop-blur-md">
                <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                        <Sparkles className="h-4 w-4 text-[var(--accent-color)]" />
                        <span>
                            {hasActiveFilter
                                ? "選択メンバー全員が集まれる候補日時"
                                : "全員が集まれる候補日時"}
                        </span>
                        <span className="rounded-full border border-[var(--surface-border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                            {candidates.length}件
                        </span>
                    </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                    {visibleCandidates.map((candidate) => {
                        const isMarked = isCandidateMarked(candidate, markups);
                        const dayStart = getLocalDayStartMs(candidate.startMs);
                        return (
                            <div
                                key={`${candidate.startMs}-${candidate.endMs}`}
                                className="inline-flex items-center overflow-hidden rounded-lg border border-[var(--surface-border)] bg-[var(--surface-muted)]"
                            >
                                <button
                                    type="button"
                                    onClick={() => onJumpToDay(dayStart)}
                                    className="px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-elevated)]"
                                >
                                    {formatDateTimeRange(candidate.startMs, candidate.endMs)}
                                </button>
                                {canEdit ? (
                                    <button
                                        type="button"
                                        onClick={() => onToggleMarkup(candidate)}
                                        title={
                                            isMarked
                                                ? "確定マークアップを解除"
                                                : "この日時を確定マークアップに登録"
                                        }
                                        className={
                                            isMarked
                                                ? "border-l border-[var(--surface-border)] bg-[var(--accent-color)] px-2 py-1.5 text-[11px] font-semibold text-[var(--accent-text)]"
                                                : "border-l border-[var(--surface-border)] px-2 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                        }
                                    >
                                        <Pin className="h-3.5 w-3.5" />
                                    </button>
                                ) : null}
                            </div>
                        );
                    })}
                </div>
            </div>
        </section>
    );
};
