import { Flame, Pin, X } from "lucide-react";
import { useMemo, useState } from "react";
import { DAY_MS, QUARTER_HOUR_MS } from "../constants/protocol.ts";
import { cn } from "../lib/cn.ts";
import { buildHeatmapSlots } from "../lib/schedule-analyzer.ts";
import {
    formatDateTimeRange,
    formatShortDate,
    formatTimeHm,
    getLocalDayStartMs,
} from "../lib/time-utils.ts";
import type { CalendarData, HeatmapSlot } from "../types/calendar.ts";
import type { UserProfile } from "../types/user.ts";

/** 全画面ヒートマップダイアログのProps */
export interface HeatmapDialogProps {
    isOpen: boolean;
    calendar: CalendarData;
    profiles: Readonly<Record<string, UserProfile>>;
    filteredMemberIds: readonly string[];
    canEdit: boolean;
    onClose: () => void;
    onAddMarkupRange: (startMs: number, endMs: number) => void;
}

const getSlotOpacityClass = (slot: HeatmapSlot): string => {
    if (slot.unavailableIds.length > 0) {
        return "bg-rose-500/25 border-rose-500/30";
    }
    if (slot.availableRatio >= 1) {
        return "bg-emerald-500/85 border-emerald-500";
    }
    if (slot.availableRatio >= 0.66) {
        return "bg-emerald-500/55 border-emerald-500/60";
    }
    if (slot.availableRatio >= 0.33) {
        return "bg-emerald-500/30 border-emerald-500/35";
    }
    if (slot.availableIds.length > 0) {
        return "bg-emerald-500/15 border-emerald-500/20";
    }
    return "bg-[var(--surface-muted)] border-[var(--surface-border)]";
};

/**
 * 15分単位のメンバー空き状況重複度を全画面で可視化するマットダイアログ。
 */
export const HeatmapDialog = ({
    isOpen,
    calendar,
    profiles,
    filteredMemberIds,
    canEdit,
    onClose,
    onAddMarkupRange,
}: HeatmapDialogProps) => {
    const [selectedSlot, setSelectedSlot] = useState<HeatmapSlot | null>(null);

    const groupedByDay = useMemo(() => {
        if (!isOpen) {
            return [];
        }
        const slots = buildHeatmapSlots(calendar, filteredMemberIds);
        if (slots.length === 0) {
            return [];
        }

        const firstSlot = slots[0];
        const lastSlot = slots[slots.length - 1];
        if (!firstSlot || !lastSlot) {
            return [];
        }

        const startDay = getLocalDayStartMs(firstSlot.startMs);
        const endDay = getLocalDayStartMs(lastSlot.endMs - 1);
        const slotMap = new Map<number, HeatmapSlot>();
        for (const slot of slots) {
            slotMap.set(slot.startMs, slot);
        }

        const days: Array<{ dayStartMs: number; slots: HeatmapSlot[] }> = [];
        for (let dayMs = startDay; dayMs <= endDay; dayMs += DAY_MS) {
            const daySlots: HeatmapSlot[] = [];
            let hasAnyActivity = false;
            for (let quarter = 0; quarter < 96; quarter += 1) {
                const slotStart = dayMs + quarter * QUARTER_HOUR_MS;
                const found = slotMap.get(slotStart);
                if (found) {
                    daySlots.push(found);
                    if (found.availableIds.length > 0 || found.unavailableIds.length > 0) {
                        hasAnyActivity = true;
                    }
                } else {
                    daySlots.push({
                        startMs: slotStart,
                        endMs: slotStart + QUARTER_HOUR_MS,
                        availableIds: [],
                        unavailableIds: [],
                        availableRatio: 0,
                    });
                }
            }
            if (hasAnyActivity) {
                days.push({ dayStartMs: dayMs, slots: daySlots });
            }
        }
        return days;
    }, [calendar, filteredMemberIds, isOpen]);

    if (!isOpen) {
        return null;
    }

    const resolveMemberName = (discordId: string): string => {
        return profiles[discordId]?.displayName ?? `メンバー (${discordId.slice(-4)})`;
    };

    return (
        <div className="fixed inset-0 z-50 flex flex-col bg-[var(--surface-elevated)] backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-[var(--surface-border)] px-4 py-3 sm:px-6">
                <div className="flex items-center gap-2">
                    <Flame className="h-5 w-5 text-[var(--accent-color)]" />
                    <div>
                        <h2 className="text-base font-bold text-[var(--text-primary)]">
                            15分単位空き状況ヒートマップ
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)]">
                            濃い緑ほど全員の「空いてる」が重複（赤は「空いてない」有り）
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="閉じる"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--surface-border)] bg-[var(--surface-muted)] text-[var(--text-primary)]"
                >
                    <X className="h-4 w-4" />
                </button>
            </div>

            <div className="flex-1 overflow-auto p-4 sm:p-6">
                {groupedByDay.length === 0 ? (
                    <div className="mx-auto max-w-lg rounded-2xl border border-dashed border-[var(--surface-border)] bg-[var(--surface-base)] p-8 text-center text-sm text-[var(--text-secondary)]">
                        表示できる予定データがまだありません。
                    </div>
                ) : (
                    <div className="mx-auto max-w-6xl space-y-3">
                        <div className="flex items-center gap-3 pl-24 text-[10px] tabular-nums text-[var(--text-secondary)]">
                            {["00", "03", "06", "09", "12", "15", "18", "21", "24"].map((h) => (
                                <span key={h} className="flex-1 text-left">
                                    {h}:00
                                </span>
                            ))}
                        </div>

                        {groupedByDay.map((day) => (
                            <div
                                key={day.dayStartMs}
                                className="flex items-center gap-2 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-base)] p-2"
                            >
                                <span className="w-20 shrink-0 text-xs font-semibold text-[var(--text-primary)]">
                                    {formatShortDate(day.dayStartMs)}
                                </span>
                                <div className="grid flex-1 grid-cols-[repeat(96,minmax(0,1fr))] gap-px">
                                    {day.slots.map((slot) => {
                                        const isSelected = selectedSlot?.startMs === slot.startMs;
                                        return (
                                            <button
                                                key={slot.startMs}
                                                type="button"
                                                onClick={() => setSelectedSlot(slot)}
                                                title={`${formatTimeHm(slot.startMs, day.dayStartMs)}〜${formatTimeHm(slot.endMs, day.dayStartMs)}`}
                                                className={cn(
                                                    "h-7 border transition-opacity",
                                                    getSlotOpacityClass(slot),
                                                    isSelected
                                                        ? "ring-2 ring-[var(--accent-color)]"
                                                        : "",
                                                )}
                                            />
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {selectedSlot ? (
                <div className="border-t border-[var(--surface-border)] bg-[var(--surface-base)] px-4 py-3 sm:px-6">
                    <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
                        <div>
                            <p className="text-xs font-bold text-[var(--text-primary)]">
                                {formatDateTimeRange(selectedSlot.startMs, selectedSlot.endMs)}
                            </p>
                            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                                空いてる:{" "}
                                {selectedSlot.availableIds.length > 0
                                    ? selectedSlot.availableIds.map(resolveMemberName).join(", ")
                                    : "なし"}
                                {" / "}
                                空いてない:{" "}
                                {selectedSlot.unavailableIds.length > 0
                                    ? selectedSlot.unavailableIds.map(resolveMemberName).join(", ")
                                    : "なし"}
                            </p>
                        </div>

                        {canEdit ? (
                            <button
                                type="button"
                                onClick={() =>
                                    onAddMarkupRange(selectedSlot.startMs, selectedSlot.endMs)
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent-color)] bg-[var(--accent-color)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)]"
                            >
                                <Pin className="h-3.5 w-3.5" />
                                この枠を確定マークアップ
                            </button>
                        ) : null}
                    </div>
                </div>
            ) : null}
        </div>
    );
};
