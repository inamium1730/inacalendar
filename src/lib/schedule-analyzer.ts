import { QUARTER_HOUR_MS } from "../constants/protocol.ts";
import type {
    CalendarData,
    HeatmapSlot,
    MarkupInterval,
    PickupCandidate,
} from "../types/calendar.ts";
import { ceilToQuarterHour, snapToQuarterHour } from "./time-utils.ts";

/** 日付セル内のメンバー別状態サマリー */
export interface DayMemberBadge {
    discordId: string;
    hasAvailable: boolean;
    hasUnavailable: boolean;
}

/** 日付セル描画に必要なアクティビティ情報 */
export interface DayActivitySummary {
    badges: DayMemberBadge[];
    dayMarkups: MarkupInterval[];
    availableMemberCount: number;
    unavailableMemberCount: number;
}

const resolveTargetMemberIds = (
    calendar: CalendarData,
    filterMemberIds: readonly string[],
): string[] => {
    if (filterMemberIds.length > 0) {
        const availableSet = new Set(calendar.members.map((member) => member.discordId));
        return filterMemberIds.filter((id) => availableSet.has(id));
    }
    return calendar.members.map((member) => member.discordId);
};

const getAnalysisWindow = (
    calendar: CalendarData,
    range?: { startMs: number; endMs: number },
): { startMs: number; endMs: number } | null => {
    if (range) {
        const startMs = snapToQuarterHour(range.startMs);
        const endMs = snapToQuarterHour(range.endMs);
        return endMs > startMs ? { startMs, endMs } : null;
    }

    let minMs = Number.POSITIVE_INFINITY;
    let maxMs = Number.NEGATIVE_INFINITY;
    for (const member of calendar.members) {
        for (const interval of member.intervals) {
            if (interval.startMs < minMs) {
                minMs = interval.startMs;
            }
            if (interval.endMs > maxMs) {
                maxMs = interval.endMs;
            }
        }
    }

    if (!Number.isFinite(minMs) || !Number.isFinite(maxMs) || maxMs <= minMs) {
        return null;
    }
    return {
        startMs: snapToQuarterHour(minMs),
        endMs: snapToQuarterHour(maxMs),
    };
};

/**
 * 指定範囲における15分単位のメンバー空き状況ヒートマップを生成する。
 */
export const buildHeatmapSlots = (
    calendar: CalendarData,
    filterMemberIds: readonly string[] = [],
    range?: { startMs: number; endMs: number },
): HeatmapSlot[] => {
    const targetIds = resolveTargetMemberIds(calendar, filterMemberIds);
    const windowRange = getAnalysisWindow(calendar, range);
    if (!windowRange || targetIds.length === 0) {
        return [];
    }

    const targetSet = new Set(targetIds);
    const targetMembers = calendar.members.filter((member) => targetSet.has(member.discordId));
    const slotCount = Math.round((windowRange.endMs - windowRange.startMs) / QUARTER_HOUR_MS);
    const slots: HeatmapSlot[] = [];

    for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
        const slotStart = windowRange.startMs + slotIndex * QUARTER_HOUR_MS;
        const slotEnd = slotStart + QUARTER_HOUR_MS;
        const availableIds: string[] = [];
        const unavailableIds: string[] = [];

        for (const member of targetMembers) {
            let memberStatus: "available" | "unavailable" | null = null;
            for (const interval of member.intervals) {
                if (interval.startMs <= slotStart && interval.endMs >= slotEnd) {
                    memberStatus = interval.type;
                    if (interval.type === "unavailable") {
                        break;
                    }
                }
            }
            if (memberStatus === "available") {
                availableIds.push(member.discordId);
            } else if (memberStatus === "unavailable") {
                unavailableIds.push(member.discordId);
            }
        }

        const effectiveAvailable = unavailableIds.length === 0 ? availableIds.length : 0;
        const availableRatio =
            targetMembers.length > 0 ? effectiveAvailable / targetMembers.length : 0;

        slots.push({
            startMs: slotStart,
            endMs: slotEnd,
            availableIds,
            unavailableIds,
            availableRatio,
        });
    }

    return slots;
};

/**
 * 対象メンバー全員が「空いてる」かつ「空いてない」が0人である連続日時区間を自動抽出する。
 */
export const extractPickupCandidates = (
    calendar: CalendarData,
    filterMemberIds: readonly string[] = [],
    minStartMs?: number,
): PickupCandidate[] => {
    const targetIds = resolveTargetMemberIds(calendar, filterMemberIds);
    if (targetIds.length === 0) {
        return [];
    }

    const slots = buildHeatmapSlots(calendar, targetIds);
    const effectiveMinMs =
        minStartMs !== undefined ? ceilToQuarterHour(minStartMs) : Number.NEGATIVE_INFINITY;

    const candidates: PickupCandidate[] = [];
    let currentStart: number | null = null;
    let currentEnd: number | null = null;

    for (const slot of slots) {
        if (slot.endMs <= effectiveMinMs) {
            continue;
        }
        const clippedStart = Math.max(slot.startMs, effectiveMinMs);
        if (clippedStart >= slot.endMs) {
            continue;
        }

        const isFullConsensus =
            slot.unavailableIds.length === 0 && slot.availableIds.length === targetIds.length;

        if (isFullConsensus) {
            if (currentStart !== null && currentEnd === clippedStart) {
                currentEnd = slot.endMs;
            } else {
                if (currentStart !== null && currentEnd !== null) {
                    candidates.push({
                        startMs: currentStart,
                        endMs: currentEnd,
                        memberIds: [...targetIds],
                    });
                }
                currentStart = clippedStart;
                currentEnd = slot.endMs;
            }
        } else if (currentStart !== null && currentEnd !== null) {
            candidates.push({
                startMs: currentStart,
                endMs: currentEnd,
                memberIds: [...targetIds],
            });
            currentStart = null;
            currentEnd = null;
        }
    }

    if (currentStart !== null && currentEnd !== null) {
        candidates.push({
            startMs: currentStart,
            endMs: currentEnd,
            memberIds: [...targetIds],
        });
    }

    return candidates;
};

/**
 * 指定1日セル内に予定やマークアップを持つメンバーと確定区間を集計する。
 */
export const getDayActivity = (
    calendar: CalendarData,
    dayStartMs: number,
    dayEndMs: number,
): DayActivitySummary => {
    const badges: DayMemberBadge[] = [];
    let availableMemberCount = 0;
    let unavailableMemberCount = 0;

    for (const member of calendar.members) {
        let hasAvailable = false;
        let hasUnavailable = false;
        for (const interval of member.intervals) {
            if (interval.endMs > dayStartMs && interval.startMs < dayEndMs) {
                if (interval.type === "available") {
                    hasAvailable = true;
                } else {
                    hasUnavailable = true;
                }
            }
        }
        if (hasAvailable || hasUnavailable) {
            badges.push({
                discordId: member.discordId,
                hasAvailable,
                hasUnavailable,
            });
            if (hasAvailable) {
                availableMemberCount += 1;
            }
            if (hasUnavailable) {
                unavailableMemberCount += 1;
            }
        }
    }

    const dayMarkups = calendar.markups.filter(
        (markup) => markup.endMs > dayStartMs && markup.startMs < dayEndMs,
    );

    return {
        badges,
        dayMarkups,
        availableMemberCount,
        unavailableMemberCount,
    };
};
