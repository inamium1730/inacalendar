import { DEFAULT_CALENDAR_TITLE } from "../constants/protocol.ts";
import type {
    CalendarData,
    ConflictChoice,
    MemberSchedule,
    MergeConflictItem,
    MergeResult,
    MergeStrategy,
    TimeInterval,
} from "../types/calendar.ts";
import { MergeConflictError } from "./errors.ts";
import { applyIntervalToList, normalizeMarkups } from "./time-utils.ts";

const hasOppositeOverlap = (left: TimeInterval, right: TimeInterval): boolean => {
    return left.type !== right.type && left.startMs < right.endMs && right.startMs < left.endMs;
};

const mergeMemberIntervals = (
    baseIntervals: readonly TimeInterval[],
    incomingIntervals: readonly TimeInterval[],
    strategy: MergeStrategy,
    discordId: string,
): TimeInterval[] => {
    if (strategy === "strict") {
        for (const baseItem of baseIntervals) {
            for (const incomingItem of incomingIntervals) {
                if (hasOppositeOverlap(baseItem, incomingItem)) {
                    throw new MergeConflictError(
                        `メンバー(${discordId})の同一時間帯に「空いてる」と「空いてない」の競合があります。`,
                    );
                }
            }
        }
    }

    let result: TimeInterval[] = [...baseIntervals];
    if (strategy === "prefer-base") {
        result = [...incomingIntervals];
        for (const baseItem of baseIntervals) {
            result = applyIntervalToList(result, baseItem);
        }
        return result;
    }

    for (const incomingItem of incomingIntervals) {
        result = applyIntervalToList(result, incomingItem);
    }
    return result;
};

/**
 * 2つのカレンダーデータを統合し、メンバー予定と確定マークアップをマージする。
 * @throws {MergeConflictError} strategyが "strict" で同一メンバーの相反予定が重複した場合
 */
export const mergeCalendars = (
    base: CalendarData,
    incoming: CalendarData,
    strategy: MergeStrategy = "prefer-incoming",
): MergeResult => {
    const memberMap = new Map<string, TimeInterval[]>();
    for (const member of base.members) {
        memberMap.set(member.discordId, [...member.intervals]);
    }

    let addedMembersCount = 0;
    let updatedMembersCount = 0;

    for (const incomingMember of incoming.members) {
        const existing = memberMap.get(incomingMember.discordId);
        if (!existing) {
            let normalized: TimeInterval[] = [];
            for (const interval of incomingMember.intervals) {
                normalized = applyIntervalToList(normalized, interval);
            }
            memberMap.set(incomingMember.discordId, normalized);
            addedMembersCount += 1;
        } else {
            const mergedIntervals = mergeMemberIntervals(
                existing,
                incomingMember.intervals,
                strategy,
                incomingMember.discordId,
            );
            memberMap.set(incomingMember.discordId, mergedIntervals);
            updatedMembersCount += 1;
        }
    }

    const mergedMembers: MemberSchedule[] = [];
    for (const [discordId, intervals] of memberMap.entries()) {
        if (intervals.length > 0) {
            mergedMembers.push({ discordId, intervals });
        }
    }

    const baseMarkups = normalizeMarkups(base.markups);
    const mergedMarkups = normalizeMarkups([...baseMarkups, ...incoming.markups]);
    const addedMarkupsCount = Math.max(0, mergedMarkups.length - baseMarkups.length);

    const resolvedTitle =
        base.title !== DEFAULT_CALENDAR_TITLE
            ? base.title
            : incoming.title || DEFAULT_CALENDAR_TITLE;

    return {
        merged: {
            title: resolvedTitle,
            members: mergedMembers,
            markups: mergedMarkups,
        },
        addedMembersCount,
        updatedMembersCount,
        addedMarkupsCount,
    };
};

/**
 * 2つのカレンダー間で同一メンバーの相反予定が重複する競合区間を一覧化する。
 */
export const detectCalendarConflicts = (
    base: CalendarData,
    incoming: CalendarData,
): MergeConflictItem[] => {
    const baseByMember = new Map<string, readonly TimeInterval[]>();
    for (const member of base.members) {
        baseByMember.set(member.discordId, member.intervals);
    }

    const rawConflicts: MergeConflictItem[] = [];
    for (const incomingMember of incoming.members) {
        const baseIntervals = baseByMember.get(incomingMember.discordId);
        if (!baseIntervals) {
            continue;
        }
        for (const baseItem of baseIntervals) {
            for (const incomingItem of incomingMember.intervals) {
                if (!hasOppositeOverlap(baseItem, incomingItem)) {
                    continue;
                }
                const startMs = Math.max(baseItem.startMs, incomingItem.startMs);
                const endMs = Math.min(baseItem.endMs, incomingItem.endMs);
                if (endMs > startMs) {
                    rawConflicts.push({
                        id: `${incomingMember.discordId}-${startMs}-${endMs}`,
                        discordId: incomingMember.discordId,
                        startMs,
                        endMs,
                        baseType: baseItem.type,
                        incomingType: incomingItem.type,
                    });
                }
            }
        }
    }

    rawConflicts.sort(
        (left, right) =>
            left.discordId.localeCompare(right.discordId) || left.startMs - right.startMs,
    );

    const coalesced: MergeConflictItem[] = [];
    for (const item of rawConflicts) {
        const previous = coalesced[coalesced.length - 1];
        if (
            previous &&
            previous.discordId === item.discordId &&
            previous.baseType === item.baseType &&
            previous.incomingType === item.incomingType &&
            item.startMs <= previous.endMs
        ) {
            previous.endMs = Math.max(previous.endMs, item.endMs);
            previous.id = `${previous.discordId}-${previous.startMs}-${previous.endMs}`;
        } else {
            coalesced.push({ ...item });
        }
    }
    return coalesced;
};

/**
 * 各競合に対するユーザーの個別選択結果を用いて2つのカレンダーを統合する。
 */
export const applyMergeWithResolutions = (
    base: CalendarData,
    incoming: CalendarData,
    resolutions: Readonly<Record<string, ConflictChoice>>,
): MergeResult => {
    const conflicts = detectCalendarConflicts(base, incoming);
    const conflictsByMember = new Map<string, MergeConflictItem[]>();
    for (const conflict of conflicts) {
        const list = conflictsByMember.get(conflict.discordId) ?? [];
        list.push(conflict);
        conflictsByMember.set(conflict.discordId, list);
    }

    const baseResult = mergeCalendars(base, incoming, "prefer-incoming");
    const resolvedMembers: MemberSchedule[] = baseResult.merged.members
        .map((member) => {
            const memberConflicts = conflictsByMember.get(member.discordId);
            if (!memberConflicts || memberConflicts.length === 0) {
                return member;
            }
            let updatedIntervals = [...member.intervals];
            for (const conflict of memberConflicts) {
                const choice = resolutions[conflict.id] ?? "incoming";
                const chosenType = choice === "base" ? conflict.baseType : conflict.incomingType;
                updatedIntervals = applyIntervalToList(updatedIntervals, {
                    type: chosenType,
                    startMs: conflict.startMs,
                    endMs: conflict.endMs,
                });
            }
            return { discordId: member.discordId, intervals: updatedIntervals };
        })
        .filter((member) => member.intervals.length > 0);

    return {
        merged: {
            title: baseResult.merged.title,
            members: resolvedMembers,
            markups: baseResult.merged.markups,
        },
        addedMembersCount: baseResult.addedMembersCount,
        updatedMembersCount: baseResult.updatedMembersCount,
        addedMarkupsCount: baseResult.addedMarkupsCount,
    };
};
