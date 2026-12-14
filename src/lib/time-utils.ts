import { DAY_MS, QUARTER_HOUR_MS } from "../constants/protocol.ts";
import type { MarkupInterval, TimeInterval } from "../types/calendar.ts";

/**
 * ミリ秒タイムスタンプを最も近い15分単位境界へ丸める。
 */
export const snapToQuarterHour = (ms: number): number => {
    return Math.round(ms / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;
};

/**
 * ミリ秒タイムスタンプを15分単位境界へ切り上げる。
 */
export const ceilToQuarterHour = (ms: number): number => {
    return Math.ceil(ms / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;
};

/**
 * 指定時刻が属するローカル日付の 00:00:00.000 を返す。
 */
export const getLocalDayStartMs = (ms: number): number => {
    const date = new Date(ms);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0).getTime();
};

/**
 * 指定時刻が属するローカル日付の翌日 00:00:00.000（24:00境界）を返す。
 */
export const getLocalDayEndMs = (ms: number): number => {
    const date = new Date(ms);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 0, 0, 0, 0).getTime();
};

/**
 * 指定年月のカレンダーグリッドに表示する日曜始まりの日付開始時刻一覧を返す。
 */
export const getMonthGridDays = (year: number, monthIndex: number): number[] => {
    const firstDay = new Date(year, monthIndex, 1, 0, 0, 0, 0);
    const lastDay = new Date(year, monthIndex + 1, 0, 0, 0, 0, 0);
    const startWeekday = firstDay.getDay();
    const totalDaysInMonth = lastDay.getDate();
    const totalCells = Math.ceil((startWeekday + totalDaysInMonth) / 7) * 7;

    const days: number[] = [];
    for (let index = 0; index < totalCells; index += 1) {
        const dayOffset = index - startWeekday;
        days.push(new Date(year, monthIndex, 1 + dayOffset, 0, 0, 0, 0).getTime());
    }
    return days;
};

/**
 * 指定区間の範囲を既存区間リストから切り抜き、重複のない配列を返す。
 */
export const removeRangeFromIntervals = (
    existing: readonly TimeInterval[],
    startMs: number,
    endMs: number,
): TimeInterval[] => {
    const normalizedStart = snapToQuarterHour(startMs);
    const normalizedEnd = snapToQuarterHour(endMs);
    if (normalizedEnd <= normalizedStart) {
        return [...existing];
    }

    const result: TimeInterval[] = [];
    for (const item of existing) {
        if (item.endMs <= normalizedStart || item.startMs >= normalizedEnd) {
            result.push(item);
            continue;
        }
        if (item.startMs < normalizedStart) {
            result.push({
                type: item.type,
                startMs: item.startMs,
                endMs: normalizedStart,
            });
        }
        if (item.endMs > normalizedEnd) {
            result.push({
                type: item.type,
                startMs: normalizedEnd,
                endMs: item.endMs,
            });
        }
    }
    return result;
};

/**
 * 既存区間リストへ新しい区間を上書き適用し、同種別の隣接区間を結合して正規化する。
 */
export const applyIntervalToList = (
    existing: readonly TimeInterval[],
    incoming: TimeInterval,
): TimeInterval[] => {
    const normalizedStart = snapToQuarterHour(incoming.startMs);
    const normalizedEnd = snapToQuarterHour(incoming.endMs);
    if (normalizedEnd <= normalizedStart) {
        return [...existing];
    }

    const stripped = removeRangeFromIntervals(existing, normalizedStart, normalizedEnd);
    stripped.push({
        type: incoming.type,
        startMs: normalizedStart,
        endMs: normalizedEnd,
    });
    stripped.sort((left, right) => left.startMs - right.startMs);

    const merged: TimeInterval[] = [];
    for (const item of stripped) {
        const previous = merged[merged.length - 1];
        if (previous && previous.type === item.type && previous.endMs >= item.startMs) {
            previous.endMs = Math.max(previous.endMs, item.endMs);
        } else {
            merged.push({ ...item });
        }
    }
    return merged;
};

/**
 * 確定マークアップ配列の重複・連続区間を結合し、時刻昇順で正規化する。
 */
export const normalizeMarkups = (markups: readonly MarkupInterval[]): MarkupInterval[] => {
    const cleaned: MarkupInterval[] = [];
    for (const item of markups) {
        const startMs = snapToQuarterHour(item.startMs);
        const endMs = snapToQuarterHour(item.endMs);
        if (endMs > startMs) {
            cleaned.push({ startMs, endMs });
        }
    }
    cleaned.sort((left, right) => left.startMs - right.startMs);

    const merged: MarkupInterval[] = [];
    for (const item of cleaned) {
        const previous = merged[merged.length - 1];
        if (previous && previous.endMs >= item.startMs) {
            previous.endMs = Math.max(previous.endMs, item.endMs);
        } else {
            merged.push({ ...item });
        }
    }
    return merged;
};

/**
 * 指定範囲のマークアップを既存リストから削除または分割する。
 */
export const removeRangeFromMarkups = (
    existing: readonly MarkupInterval[],
    startMs: number,
    endMs: number,
): MarkupInterval[] => {
    const normalizedStart = snapToQuarterHour(startMs);
    const normalizedEnd = snapToQuarterHour(endMs);
    if (normalizedEnd <= normalizedStart) {
        return [...existing];
    }

    const result: MarkupInterval[] = [];
    for (const item of existing) {
        if (item.endMs <= normalizedStart || item.startMs >= normalizedEnd) {
            result.push(item);
            continue;
        }
        if (item.startMs < normalizedStart) {
            result.push({ startMs: item.startMs, endMs: normalizedStart });
        }
        if (item.endMs > normalizedEnd) {
            result.push({ startMs: normalizedEnd, endMs: item.endMs });
        }
    }
    return result;
};

/**
 * 月見出し表示（例: "2026年 12月"）を返す。
 */
export const formatMonthHeading = (year: number, monthIndex: number): string => {
    return `${year}年 ${monthIndex + 1}月`;
};

/**
 * 短い日付曜日表記（例: "12/14(月)"）を返す。
 */
export const formatShortDate = (ms: number): string => {
    const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
    const date = new Date(ms);
    const weekdayLabel = weekdays[date.getDay()] ?? "";
    return `${date.getMonth() + 1}/${date.getDate()}(${weekdayLabel})`;
};

/**
 * 15分刻みの時刻文字列（翌日境界は "24:00"）を返す。
 */
export const formatTimeHm = (ms: number, referenceDayStartMs?: number): string => {
    if (referenceDayStartMs !== undefined && ms === referenceDayStartMs + DAY_MS) {
        return "24:00";
    }
    const date = new Date(ms);
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    return `${hours}:${minutes}`;
};

/**
 * 日時範囲を人が読みやすい形式へ整形する。
 */
export const formatDateTimeRange = (startMs: number, endMs: number): string => {
    const startDay = getLocalDayStartMs(startMs);
    const isSingleDay = endMs <= startDay + DAY_MS;
    if (isSingleDay) {
        const startLabel = formatTimeHm(startMs, startDay);
        const endLabel = formatTimeHm(endMs, startDay);
        if (startLabel === "00:00" && endLabel === "24:00") {
            return `${formatShortDate(startMs)} 終日`;
        }
        return `${formatShortDate(startMs)} ${startLabel}〜${endLabel}`;
    }

    const endReferenceStart = getLocalDayStartMs(endMs - 1);
    const endLabel =
        endMs === endReferenceStart + DAY_MS
            ? `${formatShortDate(endReferenceStart)} 24:00`
            : `${formatShortDate(endMs)} ${formatTimeHm(endMs)}`;
    return `${formatShortDate(startMs)} ${formatTimeHm(startMs)} 〜 ${endLabel}`;
};
