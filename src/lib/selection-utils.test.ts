import { describe, expect, it } from "vitest";
import { DAY_MS } from "../constants/protocol.ts";
import {
    applyContinuousDeltaToRanges,
    computeSnappedRanges,
    computeZoomOriginTranslateX,
    computeZoomScaleX,
    countUniqueSelectedDays,
    easeInOutQuad,
    easeOutQuad,
    interpolateRanges,
    mergeOverlappingSelectionRanges,
    snapToDayBoundary,
    toggleDayInSelectionRanges,
    viewportToUnscaledPoint,
} from "./selection-utils.ts";

const makeLocalMs = (year: number, month: number, day: number, hour = 0, minute = 0): number => {
    return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
};

describe("selection-utils", () => {
    it("easeOutQuad と easeInOutQuad が境界値と単調性を満たす", () => {
        expect(easeOutQuad(-0.5)).toBe(0);
        expect(easeOutQuad(0)).toBe(0);
        expect(easeOutQuad(0.5)).toBe(0.75);
        expect(easeOutQuad(1)).toBe(1);
        expect(easeOutQuad(1.5)).toBe(1);

        expect(easeInOutQuad(-0.2)).toBe(0);
        expect(easeInOutQuad(0)).toBe(0);
        expect(easeInOutQuad(0.25)).toBeCloseTo(0.125, 6);
        expect(easeInOutQuad(0.5)).toBe(0.5);
        expect(easeInOutQuad(0.75)).toBeCloseTo(0.875, 6);
        expect(easeInOutQuad(1)).toBe(1);
        expect(easeInOutQuad(1.2)).toBe(1);
    });

    it("snapToDayBoundary が昼12時を境に当日0時・翌日0時へ丸める", () => {
        const dayStart = makeLocalMs(2026, 12, 15, 0, 0);
        const dayEnd = makeLocalMs(2026, 12, 16, 0, 0);

        expect(snapToDayBoundary(makeLocalMs(2026, 12, 15, 11, 59))).toBe(dayStart);
        expect(snapToDayBoundary(makeLocalMs(2026, 12, 15, 12, 0))).toBe(dayEnd);
        expect(snapToDayBoundary(makeLocalMs(2026, 12, 15, 18, 30))).toBe(dayEnd);
    });

    it("applyContinuousDeltaToRanges がスナップせず連続値を返し、最小15分と過去時刻を保護する", () => {
        const day15 = makeLocalMs(2026, 12, 15, 0, 0);
        const day20 = makeLocalMs(2026, 12, 20, 0, 0);
        const minFuture = makeLocalMs(2026, 12, 15, 10, 15);
        const initial = [
            { id: "r1", startMs: day15 + 12 * 3600_000, endMs: day15 + DAY_MS },
            { id: "r2", startMs: day20, endMs: day20 + DAY_MS },
        ];

        const nonQuantizedDelta = 7 * 60_000 + 12_345;
        const movedEnd = applyContinuousDeltaToRanges(initial, "end", nonQuantizedDelta, minFuture);
        expect(movedEnd[0]?.endMs).toBe(day15 + DAY_MS + nonQuantizedDelta);
        expect(movedEnd[1]?.endMs).toBe(day20 + DAY_MS + nonQuantizedDelta);

        const clampedPast = applyContinuousDeltaToRanges(
            initial,
            "start",
            -5 * 3600_000,
            minFuture,
        );
        expect(clampedPast[0]?.startMs).toBe(minFuture);
        expect(clampedPast[1]?.startMs).toBe(day20 - 5 * 3600_000);
    });

    it("computeSnappedRanges が非ズーム時は日境界、ズーム時は15分単位で全カーソルを拡縮する", () => {
        const day15 = makeLocalMs(2026, 12, 15, 0, 0);
        const day20 = makeLocalMs(2026, 12, 20, 0, 0);
        const minFuture = makeLocalMs(2026, 12, 14, 0, 0);
        const initial = [
            { id: "r1", startMs: day15, endMs: day15 + DAY_MS },
            { id: "r2", startMs: day20, endMs: day20 + DAY_MS },
        ];

        const unzoomed = computeSnappedRanges(
            initial,
            "r1",
            "end",
            makeLocalMs(2026, 12, 16, 14, 10),
            false,
            minFuture,
        );
        expect(unzoomed[0]).toEqual({
            id: "r1",
            startMs: day15,
            endMs: makeLocalMs(2026, 12, 17, 0, 0),
        });
        expect(unzoomed[1]).toEqual({
            id: "r2",
            startMs: day20,
            endMs: makeLocalMs(2026, 12, 22, 0, 0),
        });

        const zoomed = computeSnappedRanges(
            initial,
            "r1",
            "start",
            makeLocalMs(2026, 12, 15, 9, 22),
            true,
            minFuture,
        );
        expect(zoomed[0]?.startMs).toBe(makeLocalMs(2026, 12, 15, 9, 15));
        expect(zoomed[1]?.startMs).toBe(makeLocalMs(2026, 12, 20, 9, 15));
    });

    it("開始時間と終了時間が同じ位置に重なる場合はその選択を閉じる", () => {
        const day15 = makeLocalMs(2026, 12, 15, 0, 0);
        const day16 = makeLocalMs(2026, 12, 16, 0, 0);
        const initial = [{ id: "r1", startMs: day15, endMs: day16 }];

        const collapsedContinuous = applyContinuousDeltaToRanges(initial, "end", -DAY_MS, day15);
        expect(collapsedContinuous).toEqual([]);

        const stayedFullDayUnzoomed = computeSnappedRanges(
            initial,
            "r1",
            "end",
            makeLocalMs(2026, 12, 15, 8, 0),
            false,
            day15,
        );
        expect(stayedFullDayUnzoomed[0]?.endMs).toBe(day16);

        const collapsedUnzoomed = computeSnappedRanges(
            initial,
            "r1",
            "end",
            makeLocalMs(2026, 12, 14, 20, 0),
            false,
            day15,
        );
        expect(collapsedUnzoomed).toEqual([]);

        const unzoomedEndSnapTo2400 = computeSnappedRanges(
            initial,
            "r1",
            "end",
            makeLocalMs(2026, 12, 16, 2, 0),
            false,
            day15,
        );
        expect(unzoomedEndSnapTo2400[0]?.endMs).toBe(makeLocalMs(2026, 12, 17, 0, 0));

        const unzoomedStartSnapTo0000 = computeSnappedRanges(
            [{ id: "r2", startMs: day16, endMs: makeLocalMs(2026, 12, 17, 0, 0) }],
            "r2",
            "start",
            makeLocalMs(2026, 12, 15, 22, 0),
            false,
            day15,
        );
        expect(unzoomedStartSnapTo0000[0]?.startMs).toBe(day15);

        const collapsedZoomed = computeSnappedRanges(initial, "r1", "end", day15, true, day15);
        expect(collapsedZoomed).toEqual([]);

        const collapsedStartToEnd = computeSnappedRanges(
            initial,
            "r1",
            "start",
            day16,
            true,
            day15,
        );
        expect(collapsedStartToEnd).toEqual([]);
    });

    it("interpolateRanges が区間を滑らかに補間し、countUniqueSelectedDays が重複日を除いて集計する", () => {
        const day15 = makeLocalMs(2026, 12, 15, 0, 0);
        const day16 = makeLocalMs(2026, 12, 16, 0, 0);
        const day17 = makeLocalMs(2026, 12, 17, 0, 0);

        const from = [{ id: "r1", startMs: day15, endMs: day15 + 10_000 }];
        const to = [{ id: "r1", startMs: day15, endMs: day15 + 20_000 }];
        const mid = interpolateRanges(from, to, 0.5);
        expect(mid[0]?.endMs).toBe(day15 + 15_000);

        const count = countUniqueSelectedDays([
            { id: "a", startMs: day15, endMs: day17 },
            { id: "b", startMs: day16 + 3600_000, endMs: day17 + 3600_000 },
        ]);
        expect(count).toBe(3);
    });

    it("横幅5倍ズーム起点の水平移動量と逆座標変換が往復一致する", () => {
        expect(computeZoomScaleX(0)).toBe(1);
        expect(computeZoomScaleX(1)).toBe(5);

        const canvasLeft0 = 120;
        const originLocalX = 250;
        const scaleX = computeZoomScaleX(1);

        const translateX = computeZoomOriginTranslateX(originLocalX, scaleX, 0);

        const pointerClientX = canvasLeft0 + originLocalX;
        const pointerClientY = 220;
        const unscaled = viewportToUnscaledPoint(
            pointerClientX,
            pointerClientY,
            canvasLeft0,
            translateX,
            scaleX,
        );

        expect(unscaled.x).toBeCloseTo(canvasLeft0 + originLocalX, 6);
        expect(unscaled.y).toBe(pointerClientY);
    });

    it("重複または隣接する選択区間が1つに結合され、中間の日を解除すると分割される", () => {
        const day15 = makeLocalMs(2026, 12, 15, 0, 0);
        const day16 = makeLocalMs(2026, 12, 16, 0, 0);
        const day17 = makeLocalMs(2026, 12, 17, 0, 0);
        const day18 = makeLocalMs(2026, 12, 18, 0, 0);

        const merged = mergeOverlappingSelectionRanges([
            { id: "r2", startMs: day16, endMs: day18 },
            { id: "r1", startMs: day15, endMs: day16 + 3600_000 },
        ]);
        expect(merged).toEqual([{ id: "r1", startMs: day15, endMs: day18 }]);

        let splitCounter = 0;
        const nextSplitId = (): string => {
            splitCounter += 1;
            return `split-${splitCounter}`;
        };

        const initialSeparate = [
            { id: "a", startMs: day15, endMs: day16 },
            { id: "b", startMs: day17, endMs: day18 },
        ];
        const joined = toggleDayInSelectionRanges(
            initialSeparate,
            day16,
            day17,
            { id: "c", startMs: day16, endMs: day17 },
            nextSplitId,
        );
        expect(joined).toEqual([{ id: "a", startMs: day15, endMs: day18 }]);

        const split = toggleDayInSelectionRanges(
            joined,
            day16,
            day17,
            { id: "unused", startMs: day16, endMs: day17 },
            nextSplitId,
        );
        expect(split).toEqual([
            { id: "a", startMs: day15, endMs: day16 },
            { id: "split-1", startMs: day17, endMs: day18 },
        ]);
    });
});
