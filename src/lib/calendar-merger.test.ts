import { describe, expect, it } from "vitest";
import {
    DAY_MS,
    DEFAULT_CALENDAR_TITLE,
    EPOCH_BASE_MS,
    QUARTER_HOUR_MS,
} from "../constants/protocol.ts";
import type { CalendarData } from "../types/calendar.ts";
import {
    applyMergeWithResolutions,
    detectCalendarConflicts,
    mergeCalendars,
} from "./calendar-merger.ts";
import { MergeConflictError } from "./errors.ts";

describe("calendar-merger", () => {
    const day0 = EPOCH_BASE_MS + 20 * DAY_MS;

    const baseCalendar: CalendarData = {
        title: DEFAULT_CALENDAR_TITLE,
        members: [
            {
                discordId: "1001",
                intervals: [
                    {
                        type: "available",
                        startMs: day0 + 18 * 4 * QUARTER_HOUR_MS,
                        endMs: day0 + 22 * 4 * QUARTER_HOUR_MS,
                    },
                ],
            },
        ],
        markups: [
            {
                startMs: day0 + 19 * 4 * QUARTER_HOUR_MS,
                endMs: day0 + 20 * 4 * QUARTER_HOUR_MS,
            },
        ],
    };

    it("新規メンバーの追加とマークアップの重複統合を行える", () => {
        const incoming: CalendarData = {
            title: "マージ元カレンダー",
            members: [
                {
                    discordId: "1002",
                    intervals: [
                        {
                            type: "available",
                            startMs: day0 + 20 * 4 * QUARTER_HOUR_MS,
                            endMs: day0 + 23 * 4 * QUARTER_HOUR_MS,
                        },
                    ],
                },
            ],
            markups: [
                {
                    startMs: day0 + 20 * 4 * QUARTER_HOUR_MS,
                    endMs: day0 + 21 * 4 * QUARTER_HOUR_MS,
                },
            ],
        };

        const result = mergeCalendars(baseCalendar, incoming, "prefer-incoming");
        expect(result.merged.title).toBe("マージ元カレンダー");
        expect(result.addedMembersCount).toBe(1);
        expect(result.merged.members).toHaveLength(2);
        expect(result.merged.markups).toEqual([
            {
                startMs: day0 + 19 * 4 * QUARTER_HOUR_MS,
                endMs: day0 + 21 * 4 * QUARTER_HOUR_MS,
            },
        ]);
    });

    it("strictモードで同一メンバーの相反予定が重複した場合はMergeConflictErrorを投げる", () => {
        const conflicting: CalendarData = {
            title: "競合カレンダー",
            members: [
                {
                    discordId: "1001",
                    intervals: [
                        {
                            type: "unavailable",
                            startMs: day0 + 20 * 4 * QUARTER_HOUR_MS,
                            endMs: day0 + 21 * 4 * QUARTER_HOUR_MS,
                        },
                    ],
                },
            ],
            markups: [],
        };

        expect(() => mergeCalendars(baseCalendar, conflicting, "strict")).toThrow(
            MergeConflictError,
        );

        const resolved = mergeCalendars(baseCalendar, conflicting, "prefer-incoming");
        expect(resolved.merged.members[0]?.intervals).toEqual([
            {
                type: "available",
                startMs: day0 + 18 * 4 * QUARTER_HOUR_MS,
                endMs: day0 + 20 * 4 * QUARTER_HOUR_MS,
            },
            {
                type: "unavailable",
                startMs: day0 + 20 * 4 * QUARTER_HOUR_MS,
                endMs: day0 + 21 * 4 * QUARTER_HOUR_MS,
            },
            {
                type: "available",
                startMs: day0 + 21 * 4 * QUARTER_HOUR_MS,
                endMs: day0 + 22 * 4 * QUARTER_HOUR_MS,
            },
        ]);
    });

    it("競合区間を検出し、ユーザーの選択（現在を残す／取り込み側で上書き）に応じて統合できる", () => {
        const conflicting: CalendarData = {
            title: "競合カレンダー",
            members: [
                {
                    discordId: "1001",
                    intervals: [
                        {
                            type: "unavailable",
                            startMs: day0 + 20 * 4 * QUARTER_HOUR_MS,
                            endMs: day0 + 21 * 4 * QUARTER_HOUR_MS,
                        },
                    ],
                },
            ],
            markups: [],
        };

        const conflicts = detectCalendarConflicts(baseCalendar, conflicting);
        expect(conflicts).toHaveLength(1);
        const firstConflict = conflicts[0];
        expect(firstConflict?.baseType).toBe("available");
        expect(firstConflict?.incomingType).toBe("unavailable");

        if (!firstConflict) {
            return;
        }

        const keepBase = applyMergeWithResolutions(baseCalendar, conflicting, {
            [firstConflict.id]: "base",
        });
        expect(keepBase.merged.members[0]?.intervals).toEqual([
            {
                type: "available",
                startMs: day0 + 18 * 4 * QUARTER_HOUR_MS,
                endMs: day0 + 22 * 4 * QUARTER_HOUR_MS,
            },
        ]);

        const takeIncoming = applyMergeWithResolutions(baseCalendar, conflicting, {
            [firstConflict.id]: "incoming",
        });
        expect(takeIncoming.merged.members[0]?.intervals).toHaveLength(3);
    });
});
