import { describe, expect, it } from "vitest";
import { DAY_MS, EPOCH_BASE_MS, QUARTER_HOUR_MS } from "../constants/protocol.ts";
import type { CalendarData } from "../types/calendar.ts";
import { buildHeatmapSlots, extractPickupCandidates, getDayActivity } from "./schedule-analyzer.ts";

describe("schedule-analyzer", () => {
    const day0 = EPOCH_BASE_MS + 10 * DAY_MS;

    const sampleCalendar: CalendarData = {
        title: "抽出テスト",
        members: [
            {
                discordId: "101",
                intervals: [
                    {
                        type: "available",
                        startMs: day0 + 20 * 4 * QUARTER_HOUR_MS,
                        endMs: day0 + 26 * 4 * QUARTER_HOUR_MS,
                    },
                ],
            },
            {
                discordId: "102",
                intervals: [
                    {
                        type: "available",
                        startMs: day0 + 21 * 4 * QUARTER_HOUR_MS,
                        endMs: day0 + 25 * 4 * QUARTER_HOUR_MS,
                    },
                    {
                        type: "unavailable",
                        startMs: day0 + 22 * 4 * QUARTER_HOUR_MS,
                        endMs: day0 + 22 * 4 * QUARTER_HOUR_MS + 2 * QUARTER_HOUR_MS,
                    },
                ],
            },
        ],
        markups: [
            {
                startMs: day0 + 23 * 4 * QUARTER_HOUR_MS,
                endMs: day0 + 24 * 4 * QUARTER_HOUR_MS,
            },
        ],
    };

    it("全員が空いているかつ空いてないが0人の連続区間を深夜跨ぎを含め自動抽出できる", () => {
        const candidates = extractPickupCandidates(sampleCalendar);
        expect(candidates).toEqual([
            {
                startMs: day0 + 21 * 4 * QUARTER_HOUR_MS,
                endMs: day0 + 22 * 4 * QUARTER_HOUR_MS,
                memberIds: ["101", "102"],
            },
            {
                startMs: day0 + 22 * 4 * QUARTER_HOUR_MS + 2 * QUARTER_HOUR_MS,
                endMs: day0 + 25 * 4 * QUARTER_HOUR_MS,
                memberIds: ["101", "102"],
            },
        ]);
    });

    it("フィルター指定メンバーのみを対象に候補区間とヒートマップ比率を算出できる", () => {
        const filteredCandidates = extractPickupCandidates(sampleCalendar, ["101"]);
        expect(filteredCandidates).toEqual([
            {
                startMs: day0 + 20 * 4 * QUARTER_HOUR_MS,
                endMs: day0 + 26 * 4 * QUARTER_HOUR_MS,
                memberIds: ["101"],
            },
        ]);

        const slots = buildHeatmapSlots(sampleCalendar, [], {
            startMs: day0 + 21 * 4 * QUARTER_HOUR_MS,
            endMs: day0 + 23 * 4 * QUARTER_HOUR_MS,
        });
        expect(slots[0]?.availableRatio).toBe(1);
        expect(slots[4]?.unavailableIds).toEqual(["102"]);
        expect(slots[4]?.availableRatio).toBe(0);
    });

    it("過去時刻境界が指定された場合は過去スロットを除外して切り詰める", () => {
        const minFuture = day0 + 23 * 4 * QUARTER_HOUR_MS + 5 * 60 * 1000;
        const candidates = extractPickupCandidates(sampleCalendar, [], minFuture);
        expect(candidates).toEqual([
            {
                startMs: day0 + 23 * 4 * QUARTER_HOUR_MS + QUARTER_HOUR_MS,
                endMs: day0 + 25 * 4 * QUARTER_HOUR_MS,
                memberIds: ["101", "102"],
            },
        ]);
    });

    it("日付セル用のアクティビティサマリーでメンバー別状態とマークアップを集計できる", () => {
        const summary = getDayActivity(sampleCalendar, day0, day0 + DAY_MS);
        expect(summary.availableMemberCount).toBe(2);
        expect(summary.unavailableMemberCount).toBe(1);
        expect(summary.dayMarkups).toHaveLength(1);
    });
});
