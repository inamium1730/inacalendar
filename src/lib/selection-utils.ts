import type { HandleSide, SelectionRange } from "../types/selection.ts";
import { getLocalDayEndMs, getLocalDayStartMs, snapToQuarterHour } from "./time-utils.ts";

export const MAX_ZOOM_SCALE_X = 5;

const clampUnit = (t: number): number => {
    if (t <= 0) {
        return 0;
    }
    if (t >= 1) {
        return 1;
    }
    return t;
};

/**
 * ズーム進行度（0〜1）から横幅拡大倍率（1倍〜10倍）を算出する。
 */
export const computeZoomScaleX = (zoomProgress: number): number => {
    return 1 + (MAX_ZOOM_SCALE_X - 1) * clampUnit(zoomProgress);
};

/**
 * EaseOutQuad イージング関数（0〜1の進行度を受け取り減速カーブ値を返す）。
 */
export const easeOutQuad = (t: number): number => {
    const clamped = clampUnit(t);
    return 1 - (1 - clamped) * (1 - clamped);
};

/**
 * EaseInOutQuad イージング関数（0〜1の進行度を受け取り加減速カーブ値を返す）。
 */
export const easeInOutQuad = (t: number): number => {
    const clamped = clampUnit(t);
    if (clamped < 0.5) {
        return 2 * clamped * clamped;
    }
    return 1 - (-2 * clamped + 2) ** 2 / 2;
};

/**
 * 任意時刻を最も近いローカル日付の 00:00 境界へスナップする。
 */
export const snapToDayBoundary = (ms: number): number => {
    const dayStart = getLocalDayStartMs(ms);
    const dayEnd = getLocalDayEndMs(ms);
    return ms - dayStart < (dayEnd - dayStart) / 2 ? dayStart : dayEnd;
};

/**
 * ドラッグ中にスナップを行わず、全選択区間へ連続的な時刻差分を適用し、開始と終了が重なった区間は閉じる。
 */
export const applyContinuousDeltaToRanges = (
    initialRanges: readonly SelectionRange[],
    side: HandleSide,
    deltaMs: number,
    minFutureMs: number,
): SelectionRange[] => {
    const result: SelectionRange[] = [];
    for (const range of initialRanges) {
        if (side === "start") {
            const nextStart = Math.max(range.startMs + deltaMs, minFutureMs);
            if (nextStart < range.endMs) {
                result.push({ id: range.id, startMs: nextStart, endMs: range.endMs });
            }
        } else {
            const nextEnd = range.endMs + deltaMs;
            if (nextEnd > range.startMs) {
                result.push({ id: range.id, startMs: range.startMs, endMs: nextEnd });
            }
        }
    }
    return result;
};

/**
 * 指を離した時点の基準区間とズーム状態に基づき、スナップ後の区間（開始と終了が重なった区間は閉じる）を計算する。
 */
export const computeSnappedRanges = (
    initialRanges: readonly SelectionRange[],
    anchorRangeId: string,
    side: HandleSide,
    rawTargetMs: number,
    isZoomed: boolean,
    minFutureMs: number,
): SelectionRange[] => {
    const anchor = initialRanges.find((range) => range.id === anchorRangeId);
    if (!anchor) {
        return [...initialRanges];
    }

    const anchorInitialMs = side === "start" ? anchor.startMs : anchor.endMs;
    let snappedTargetMs = isZoomed
        ? snapToQuarterHour(rawTargetMs)
        : side === "start"
          ? getLocalDayStartMs(rawTargetMs)
          : getLocalDayEndMs(rawTargetMs);

    if (side === "start") {
        snappedTargetMs = Math.max(minFutureMs, snapToQuarterHour(snappedTargetMs));
        if (snappedTargetMs > anchor.endMs) {
            snappedTargetMs = anchor.endMs;
        }
    } else {
        snappedTargetMs = snapToQuarterHour(snappedTargetMs);
        if (snappedTargetMs < anchor.startMs) {
            snappedTargetMs = anchor.startMs;
        }
    }

    const snappedDeltaMs = snappedTargetMs - anchorInitialMs;
    const result: SelectionRange[] = [];
    for (const range of initialRanges) {
        if (side === "start") {
            const candidate = snapToQuarterHour(range.startMs + snappedDeltaMs);
            const clampedStart = Math.max(candidate, minFutureMs);
            if (clampedStart < range.endMs) {
                result.push({ id: range.id, startMs: clampedStart, endMs: range.endMs });
            }
        } else {
            const candidate = snapToQuarterHour(range.endMs + snappedDeltaMs);
            if (candidate > range.startMs) {
                result.push({ id: range.id, startMs: range.startMs, endMs: candidate });
            }
        }
    }
    return result;
};

/**
 * 2つの選択区間配列間を進行度（0〜1）で線形補間する。
 */
export const interpolateRanges = (
    fromRanges: readonly SelectionRange[],
    toRanges: readonly SelectionRange[],
    progress: number,
): SelectionRange[] => {
    const t = clampUnit(progress);
    const fromById = new Map<string, SelectionRange>();
    for (const item of fromRanges) {
        fromById.set(item.id, item);
    }

    return toRanges.map((toRange) => {
        const fromRange = fromById.get(toRange.id);
        if (!fromRange) {
            return { ...toRange };
        }
        return {
            id: toRange.id,
            startMs: fromRange.startMs + (toRange.startMs - fromRange.startMs) * t,
            endMs: fromRange.endMs + (toRange.endMs - fromRange.endMs) * t,
        };
    });
};

/**
 * 重複または連続して隣接する選択区間を1つの区間へ結合し、開始時刻順で返す。
 */
export const mergeOverlappingSelectionRanges = (
    ranges: readonly SelectionRange[],
): SelectionRange[] => {
    const valid = ranges
        .filter((range) => range.endMs > range.startMs)
        .map((range) => ({ ...range }))
        .sort((left, right) => left.startMs - right.startMs || left.endMs - right.endMs);

    const merged: SelectionRange[] = [];
    for (const item of valid) {
        const previous = merged[merged.length - 1];
        if (previous && item.startMs <= previous.endMs) {
            previous.endMs = Math.max(previous.endMs, item.endMs);
        } else {
            merged.push(item);
        }
    }
    return merged;
};

/**
 * 指定日を選択区間リストへ追加（隣接・重複は結合）または解除（区間内なら切り抜き分割）する。
 */
export const toggleDayInSelectionRanges = (
    ranges: readonly SelectionRange[],
    dayStartMs: number,
    dayEndMs: number,
    newRange: SelectionRange,
    createSplitId: () => string,
): SelectionRange[] => {
    const hasOverlap = ranges.some((range) => range.startMs < dayEndMs && range.endMs > dayStartMs);
    if (!hasOverlap) {
        return mergeOverlappingSelectionRanges([...ranges, newRange]);
    }

    const trimmed: SelectionRange[] = [];
    for (const range of ranges) {
        if (range.endMs <= dayStartMs || range.startMs >= dayEndMs) {
            trimmed.push(range);
            continue;
        }
        if (range.startMs < dayStartMs) {
            trimmed.push({
                id: range.id,
                startMs: range.startMs,
                endMs: dayStartMs,
            });
        }
        if (range.endMs > dayEndMs) {
            trimmed.push({
                id: range.startMs < dayStartMs ? createSplitId() : range.id,
                startMs: dayEndMs,
                endMs: range.endMs,
            });
        }
    }
    return mergeOverlappingSelectionRanges(trimmed);
};

/**
 * 複数区間がカバーするユニークな日付数を数える。
 */
export const countUniqueSelectedDays = (ranges: readonly SelectionRange[]): number => {
    const days = new Set<number>();
    for (const range of ranges) {
        if (range.endMs <= range.startMs) {
            continue;
        }
        let cursor = getLocalDayStartMs(range.startMs);
        const lastDayStart = getLocalDayStartMs(range.endMs - 1);
        while (cursor <= lastDayStart) {
            days.add(cursor);
            cursor = getLocalDayEndMs(cursor);
        }
    }
    return days.size;
};

/**
 * ビューポート座標を横幅拡大前のキャンバス座標系へ逆変換する。
 */
export const viewportToUnscaledPoint = (
    clientX: number,
    clientY: number,
    canvasLeft0: number,
    translateX: number,
    scaleX: number,
): { x: number; y: number } => {
    const safeScaleX = scaleX > 0 ? scaleX : 1;
    return {
        x: canvasLeft0 + (clientX - canvasLeft0 - translateX) / safeScaleX,
        y: clientY,
    };
};

/**
 * 横方向の拡大起点を固定したまま倍率と追加パン量に応じた水平移動量を算出する。
 */
export const computeZoomOriginTranslateX = (
    originLocalX: number,
    scaleX: number,
    panX: number,
): number => {
    return originLocalX * (1 - scaleX) + panX;
};
