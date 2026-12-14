import { Check, ChevronDown, Eraser, Pin, X } from "lucide-react";
import { type CSSProperties, useMemo, useRef } from "react";
import { DAY_MS } from "../constants/protocol.ts";
import { cn } from "../lib/cn.ts";
import { getJapaneseHolidayByMs } from "../lib/japanese-holidays.ts";
import { getDayActivity } from "../lib/schedule-analyzer.ts";
import { computeZoomScaleX } from "../lib/selection-utils.ts";
import {
    ceilToQuarterHour,
    formatMonthHeading,
    formatTimeHm,
    getLocalDayStartMs,
    getMonthGridDays,
} from "../lib/time-utils.ts";
import type { CalendarData, IntervalKind } from "../types/calendar.ts";
import type { HandleSide, SelectionRange, ZoomDragState } from "../types/selection.ts";
import type { UserProfile } from "../types/user.ts";
import { TimeSnapRuler } from "./time-snap-ruler.tsx";

const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"] as const;

/** 縦スクロール月間カレンダーのProps */
export interface MonthlyCalendarProps {
    calendar: CalendarData;
    profiles: Readonly<Record<string, UserProfile>>;
    filteredMemberIds: readonly string[];
    monthCount: number;
    todayStartMs: number;
    nowMs: number;
    canEdit: boolean;
    selectionRanges: readonly SelectionRange[];
    activeRangeId: string | null;
    zoomDragState: ZoomDragState;
    onLoadMoreMonths: () => void;
    onSelectDay: (dayStartMs: number) => void;
    onToggleDay: (dayStartMs: number) => void;
    onStartLongPress: (dayStartMs: number, clientX: number, clientY: number) => void;
    onMoveLongPress: (clientX: number, clientY: number) => void;
    onCancelLongPress: () => void;
    onConsumeSuppressedClick: () => boolean;
    onStartHandleDrag: (
        rangeId: string,
        side: HandleSide,
        clientX: number,
        clientY: number,
        canvasElement: HTMLElement | null,
    ) => void;
    onApplySchedule: (kind: IntervalKind) => void;
    onApplyMarkup: () => void;
    onClearRangeSchedule: () => void;
}

/**
 * 縦スクロール月間カレンダーグリッド。連結セル選択・マルチカーソルつまみ・2倍ズーム定規を提供する。
 */
export const MonthlyCalendar = ({
    calendar,
    profiles,
    filteredMemberIds,
    monthCount,
    todayStartMs,
    nowMs,
    canEdit,
    selectionRanges,
    activeRangeId,
    zoomDragState,
    onLoadMoreMonths,
    onSelectDay,
    onToggleDay,
    onStartLongPress,
    onMoveLongPress,
    onCancelLongPress,
    onConsumeSuppressedClick,
    onStartHandleDrag,
    onApplySchedule,
    onApplyMarkup,
    onClearRangeSchedule,
}: MonthlyCalendarProps) => {
    const calendarCanvasRef = useRef<HTMLDivElement | null>(null);
    const pointerTypeRef = useRef<string>("mouse");
    const minFutureMs = ceilToQuarterHour(nowMs);
    const isSelectionMode = selectionRanges.length > 0;

    const months = useMemo(() => {
        const baseDate = new Date(todayStartMs);
        const baseYear = baseDate.getFullYear();
        const baseMonth = baseDate.getMonth();
        const list: Array<{
            year: number;
            monthIndex: number;
            days: Array<{
                dayStartMs: number;
                dateNum: number;
                weekday: number;
                isCurrentMonth: boolean;
                holidayName: string | null;
                activity: ReturnType<typeof getDayActivity>;
            }>;
        }> = [];
        for (let offset = 0; offset < monthCount; offset += 1) {
            const target = new Date(baseYear, baseMonth + offset, 1, 0, 0, 0, 0);
            const year = target.getFullYear();
            const monthIndex = target.getMonth();
            const rawDays = getMonthGridDays(year, monthIndex);
            const days = rawDays.map((dayStartMs) => {
                const dateObj = new Date(dayStartMs);
                const isCurrentMonth = dateObj.getMonth() === monthIndex;
                return {
                    dayStartMs,
                    dateNum: dateObj.getDate(),
                    weekday: dateObj.getDay(),
                    isCurrentMonth,
                    holidayName: isCurrentMonth ? getJapaneseHolidayByMs(dayStartMs) : null,
                    activity: isCurrentMonth
                        ? getDayActivity(calendar, dayStartMs, dayStartMs + DAY_MS)
                        : {
                              badges: [],
                              dayMarkups: [],
                              availableMemberCount: 0,
                              unavailableMemberCount: 0,
                          },
                };
            });
            list.push({ year, monthIndex, days });
        }
        return list;
    }, [calendar, monthCount, todayStartMs]);

    const scaleX = computeZoomScaleX(zoomDragState.zoomProgress);
    const toolbarSourceRanges =
        zoomDragState.snappedRanges.length > 0 ? zoomDragState.snappedRanges : selectionRanges;
    const activeToolbarRange = useMemo(() => {
        if (toolbarSourceRanges.length === 0) {
            return null;
        }
        return (
            toolbarSourceRanges.find((range) => range.id === activeRangeId) ??
            toolbarSourceRanges[toolbarSourceRanges.length - 1] ??
            null
        );
    }, [activeRangeId, toolbarSourceRanges]);
    const toolbarDayMs = activeToolbarRange
        ? getLocalDayStartMs(Math.max(activeToolbarRange.startMs, activeToolbarRange.endMs - 1))
        : null;
    const snappedRangeById = useMemo(() => {
        const map = new Map<string, SelectionRange>();
        for (const range of zoomDragState.snappedRanges) {
            map.set(range.id, range);
        }
        return map;
    }, [zoomDragState.snappedRanges]);
    const canvasTransformStyle: CSSProperties | undefined =
        zoomDragState.zoomProgress > 0 || zoomDragState.translateX !== 0
            ? {
                  width: `${scaleX * 100}%`,
                  transform: `translate3d(${zoomDragState.translateX}px, 0, 0)`,
                  willChange: zoomDragState.isDragging ? "transform" : undefined,
              }
            : undefined;

    return (
        <main className="relative z-0 mx-auto max-w-6xl overflow-x-clip px-3 pb-28 pt-3 sm:px-5">
            <div ref={calendarCanvasRef} style={canvasTransformStyle} className="space-y-6">
                {months.map((month) => (
                    <section
                        key={`${month.year}-${month.monthIndex}`}
                        className="overflow-visible bg-transparent p-0"
                    >
                        <div className="flex items-center justify-between px-1 py-2">
                            <h2 className="text-sm font-bold tabular-nums text-[var(--text-primary)] sm:text-base">
                                {formatMonthHeading(month.year, month.monthIndex)}
                            </h2>
                        </div>

                        <div className="grid grid-cols-7 gap-[3px] pb-1.5 text-center text-[11px] font-medium text-[var(--text-secondary)]">
                            {WEEKDAY_LABELS.map((label, weekdayIndex) => (
                                <div
                                    key={label}
                                    className={cn(
                                        "py-1",
                                        weekdayIndex === 0 ? "text-[var(--day-holiday-text)]" : "",
                                        weekdayIndex === 6 ? "text-[var(--day-saturday-text)]" : "",
                                    )}
                                >
                                    {label}
                                </div>
                            ))}
                        </div>

                        <div className="grid grid-cols-7 gap-[3px]">
                            {month.days.map((dayInfo, cellIndex) => {
                                const {
                                    dayStartMs,
                                    dateNum,
                                    weekday,
                                    isCurrentMonth,
                                    holidayName,
                                    activity,
                                } = dayInfo;
                                const isTopLeft = cellIndex === 0;
                                const isTopRight = cellIndex === 6;
                                const isBottomLeft = cellIndex === month.days.length - 7;
                                const isBottomRight = cellIndex === month.days.length - 1;
                                const cornerRadiusClass = cn(
                                    "rounded-[4px]",
                                    isTopLeft ? "rounded-tl-2xl" : "",
                                    isTopRight ? "rounded-tr-2xl" : "",
                                    isBottomLeft ? "rounded-bl-2xl" : "",
                                    isBottomRight ? "rounded-br-2xl" : "",
                                );

                                if (!isCurrentMonth) {
                                    return (
                                        <div
                                            key={dayStartMs}
                                            aria-hidden="true"
                                            className={cn(
                                                "pointer-events-none min-h-24 bg-[var(--day-cell-bg)] opacity-40 sm:min-h-28",
                                                cornerRadiusClass,
                                            )}
                                        />
                                    );
                                }

                                const isPastDay = dayStartMs < todayStartMs;
                                const isToday = dayStartMs === todayStartMs;
                                const dayEndMs = dayStartMs + DAY_MS;
                                const isHolidayOrSunday = weekday === 0 || holidayName !== null;
                                const isSaturday = weekday === 6 && !isHolidayOrSunday;

                                const hasMarkup = activity.dayMarkups.length > 0;

                                const coveringRanges = selectionRanges.filter(
                                    (range) => range.startMs < dayEndMs && range.endMs > dayStartMs,
                                );

                                const startHandles = canEdit
                                    ? selectionRanges.filter(
                                          (range) =>
                                              getLocalDayStartMs(range.startMs) === dayStartMs,
                                      )
                                    : [];

                                const endHandles = canEdit
                                    ? selectionRanges.filter(
                                          (range) =>
                                              getLocalDayStartMs(
                                                  Math.max(range.startMs, range.endMs - 1),
                                              ) === dayStartMs,
                                      )
                                    : [];

                                const showSnapRuler =
                                    zoomDragState.zoomProgress > 0.01 &&
                                    zoomDragState.focusDayMs === dayStartMs;
                                const isToolbarOwner =
                                    isSelectionMode &&
                                    !zoomDragState.isDragging &&
                                    activeToolbarRange !== null &&
                                    toolbarDayMs === dayStartMs;
                                let toolbarCenterPct = 50;
                                if (isToolbarOwner && activeToolbarRange) {
                                    const weekStartMs = new Date(
                                        month.year,
                                        month.monthIndex,
                                        dateNum - weekday,
                                        0,
                                        0,
                                        0,
                                        0,
                                    ).getTime();
                                    const clampedRowStartMs = Math.max(
                                        weekStartMs,
                                        activeToolbarRange.startMs,
                                    );
                                    const rowStartDayMs = getLocalDayStartMs(clampedRowStartMs);
                                    const rowStartWeekday = new Date(rowStartDayMs).getDay();
                                    const rowStartUnits =
                                        rowStartWeekday +
                                        (clampedRowStartMs - rowStartDayMs) / DAY_MS;
                                    const rowEndUnits =
                                        weekday + (activeToolbarRange.endMs - dayStartMs) / DAY_MS;
                                    const centerUnits = (rowStartUnits + rowEndUnits) / 2;
                                    toolbarCenterPct = (centerUnits - weekday) * 100;
                                }

                                const todayPastPct = isToday
                                    ? Math.min(
                                          100,
                                          Math.max(0, ((minFutureMs - dayStartMs) / DAY_MS) * 100),
                                      )
                                    : 0;

                                const daySurfaceClass = hasMarkup
                                    ? "bg-[var(--accent-color)]/10"
                                    : "bg-[var(--day-cell-bg)]";

                                return (
                                    <div
                                        key={dayStartMs}
                                        data-day-ms={dayStartMs}
                                        onPointerDown={(event) => {
                                            if (isPastDay) {
                                                return;
                                            }
                                            pointerTypeRef.current = event.pointerType;
                                            if (event.ctrlKey || event.metaKey) {
                                                event.preventDefault();
                                                onToggleDay(dayStartMs);
                                                return;
                                            }
                                            if (!isSelectionMode) {
                                                onStartLongPress(
                                                    dayStartMs,
                                                    event.clientX,
                                                    event.clientY,
                                                );
                                            }
                                        }}
                                        onPointerMove={(event) => {
                                            onMoveLongPress(event.clientX, event.clientY);
                                        }}
                                        onPointerUp={() => {
                                            onCancelLongPress();
                                        }}
                                        onPointerCancel={() => {
                                            onCancelLongPress();
                                        }}
                                        onClick={(event) => {
                                            if (onConsumeSuppressedClick()) {
                                                return;
                                            }
                                            if (isPastDay || event.ctrlKey || event.metaKey) {
                                                return;
                                            }
                                            if (isSelectionMode) {
                                                onToggleDay(dayStartMs);
                                                return;
                                            }
                                            if (pointerTypeRef.current !== "touch") {
                                                onSelectDay(dayStartMs);
                                            }
                                        }}
                                        onKeyDown={(event) => {
                                            if (
                                                !isPastDay &&
                                                (event.key === "Enter" || event.key === " ")
                                            ) {
                                                event.preventDefault();
                                                if (isSelectionMode) {
                                                    onToggleDay(dayStartMs);
                                                } else {
                                                    onSelectDay(dayStartMs);
                                                }
                                            }
                                        }}
                                        className={cn(
                                            "relative flex min-h-24 flex-col justify-between p-1.5 select-none sm:min-h-28 sm:p-2",
                                            cornerRadiusClass,
                                            isToolbarOwner ? "z-30" : "",
                                            zoomDragState.isDragging
                                                ? ""
                                                : "transition-colors duration-150",
                                            isPastDay
                                                ? "pointer-events-none opacity-40"
                                                : "cursor-pointer",
                                            hasMarkup
                                                ? "outline-2 -outline-offset-2 outline-[var(--accent-color)]"
                                                : "",
                                            todayPastPct > 0 ? "bg-transparent" : daySurfaceClass,
                                        )}
                                    >
                                        {todayPastPct > 0 ? (
                                            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
                                                <div
                                                    aria-hidden="true"
                                                    data-today-past-overlay="true"
                                                    className={cn(
                                                        "pointer-events-none absolute inset-y-0 left-0 z-[1] opacity-40",
                                                        daySurfaceClass,
                                                    )}
                                                    style={{ width: `${todayPastPct}%` }}
                                                />
                                                <div
                                                    aria-hidden="true"
                                                    className={cn(
                                                        "pointer-events-none absolute inset-y-0 right-0 z-[1]",
                                                        daySurfaceClass,
                                                    )}
                                                    style={{ left: `${todayPastPct}%` }}
                                                />
                                            </div>
                                        ) : null}

                                        {coveringRanges.map((range) => {
                                            const clippedStart = Math.max(
                                                dayStartMs,
                                                range.startMs,
                                            );
                                            const clippedEnd = Math.min(dayEndMs, range.endMs);
                                            const startPct =
                                                ((clippedStart - dayStartMs) / DAY_MS) * 100;
                                            const endPct =
                                                ((clippedEnd - dayStartMs) / DAY_MS) * 100;
                                            const widthPct = Math.max(0, endPct - startPct);
                                            const hasLeftCap = range.startMs >= dayStartMs;
                                            const hasRightCap = range.endMs <= dayEndMs;
                                            const isNextSameMonth =
                                                weekday !== 6 &&
                                                new Date(dayEndMs).getMonth() === month.monthIndex;
                                            const bridgesRight =
                                                range.endMs > dayEndMs && isNextSameMonth;

                                            return (
                                                <div
                                                    key={range.id}
                                                    aria-hidden="true"
                                                    className={cn(
                                                        "pointer-events-none absolute inset-y-0 z-[5] border-t-2 border-b-2 border-[var(--accent-color)] bg-[var(--accent-color)]/18",
                                                        hasLeftCap
                                                            ? "rounded-l-[4px] border-l-2"
                                                            : "",
                                                        hasRightCap
                                                            ? "rounded-r-[4px] border-r-2"
                                                            : "",
                                                    )}
                                                    style={{
                                                        left: `${startPct}%`,
                                                        width: bridgesRight
                                                            ? `calc(${widthPct}% + 4px)`
                                                            : `${widthPct}%`,
                                                    }}
                                                />
                                            );
                                        })}

                                        {showSnapRuler ? (
                                            <TimeSnapRuler
                                                zoomProgress={zoomDragState.zoomProgress}
                                            />
                                        ) : null}

                                        <div className="relative z-[6] flex items-start justify-between gap-1">
                                            <div className="flex min-w-0 items-center gap-1">
                                                <span
                                                    className={cn(
                                                        "inline-flex h-6 min-w-6 shrink-0 items-center justify-center px-1 text-xs font-bold tabular-nums",
                                                        isToday
                                                            ? "rounded-full bg-[var(--accent-color)] text-[var(--accent-text)]"
                                                            : isHolidayOrSunday
                                                              ? "text-[var(--day-holiday-text)]"
                                                              : isSaturday
                                                                ? "text-[var(--day-saturday-text)]"
                                                                : "text-[var(--text-primary)]",
                                                    )}
                                                >
                                                    {dateNum}
                                                </span>
                                                {holidayName ? (
                                                    <span
                                                        title={holidayName}
                                                        className="hidden truncate text-[10px] font-medium text-[var(--day-holiday-text)] sm:inline"
                                                    >
                                                        {holidayName}
                                                    </span>
                                                ) : null}
                                            </div>

                                            {hasMarkup ? (
                                                <span className="inline-flex shrink-0 items-center gap-0.5 bg-[var(--accent-color)] px-1 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                                                    <Pin className="h-2.5 w-2.5" />
                                                    確定
                                                </span>
                                            ) : null}
                                        </div>

                                        {holidayName ? (
                                            <p className="relative z-[6] truncate text-[9px] font-medium text-[var(--day-holiday-text)] sm:hidden">
                                                {holidayName}
                                            </p>
                                        ) : null}

                                        {activity.dayMarkups.length > 0 ? (
                                            <div className="relative z-[6] mt-1 space-y-0.5">
                                                {activity.dayMarkups.slice(0, 1).map((markup) => {
                                                    const mStart = Math.max(
                                                        dayStartMs,
                                                        markup.startMs,
                                                    );
                                                    const mEnd = Math.min(dayEndMs, markup.endMs);
                                                    return (
                                                        <p
                                                            key={`${markup.startMs}-${markup.endMs}`}
                                                            className="truncate bg-[var(--accent-color)]/20 px-1 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--text-primary)]"
                                                        >
                                                            {formatTimeHm(mStart, dayStartMs)}〜
                                                            {formatTimeHm(mEnd, dayStartMs)}
                                                        </p>
                                                    );
                                                })}
                                            </div>
                                        ) : null}

                                        {activity.badges.length > 0 ? (
                                            <div className="relative z-[6] mt-auto space-y-1 pt-1">
                                                <div className="flex flex-wrap gap-1 text-[10px] font-semibold tabular-nums">
                                                    {activity.availableMemberCount > 0 ? (
                                                        <span className="bg-emerald-500/20 px-1 text-emerald-500">
                                                            空 {activity.availableMemberCount}
                                                        </span>
                                                    ) : null}
                                                    {activity.unavailableMemberCount > 0 ? (
                                                        <span className="bg-rose-500/20 px-1 text-rose-500">
                                                            不可 {activity.unavailableMemberCount}
                                                        </span>
                                                    ) : null}
                                                </div>

                                                <div className="flex flex-wrap items-center gap-1">
                                                    {activity.badges.slice(0, 4).map((badge) => {
                                                        const profile = profiles[badge.discordId];
                                                        const initial =
                                                            profile?.displayName.slice(0, 1) ?? "?";
                                                        const isDimmedByFilter =
                                                            filteredMemberIds.length > 0 &&
                                                            !filteredMemberIds.includes(
                                                                badge.discordId,
                                                            );

                                                        return (
                                                            <div
                                                                key={badge.discordId}
                                                                title={
                                                                    profile?.displayName ??
                                                                    badge.discordId
                                                                }
                                                                className={cn(
                                                                    "relative h-5 w-5 rounded-full border",
                                                                    badge.hasAvailable &&
                                                                        !badge.hasUnavailable
                                                                        ? "border-emerald-500"
                                                                        : badge.hasUnavailable &&
                                                                            !badge.hasAvailable
                                                                          ? "border-rose-500"
                                                                          : "border-amber-500",
                                                                    isDimmedByFilter
                                                                        ? "opacity-25"
                                                                        : "opacity-100",
                                                                )}
                                                            >
                                                                {profile?.avatarUrl ? (
                                                                    <img
                                                                        src={profile.avatarUrl}
                                                                        alt={profile.displayName}
                                                                        className="h-full w-full rounded-full object-cover"
                                                                    />
                                                                ) : (
                                                                    <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--surface-muted)] text-[9px] font-bold text-[var(--text-primary)]">
                                                                        {initial}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                    {activity.badges.length > 4 ? (
                                                        <span className="text-[10px] font-semibold tabular-nums text-[var(--text-secondary)]">
                                                            +{activity.badges.length - 4}
                                                        </span>
                                                    ) : null}
                                                </div>
                                            </div>
                                        ) : null}

                                        {startHandles.map((range) => {
                                            const leftPct = Math.min(
                                                100,
                                                Math.max(
                                                    0,
                                                    ((range.startMs - dayStartMs) / DAY_MS) * 100,
                                                ),
                                            );
                                            const snappedRange = snappedRangeById.get(range.id);
                                            return (
                                                <button
                                                    key={`${range.id}-start`}
                                                    type="button"
                                                    aria-label="開始時刻ハンドルをドラッグ"
                                                    style={{ left: `${leftPct}%` }}
                                                    onPointerDown={(event) => {
                                                        event.stopPropagation();
                                                        event.preventDefault();
                                                        onStartHandleDrag(
                                                            range.id,
                                                            "start",
                                                            event.clientX,
                                                            event.clientY,
                                                            calendarCanvasRef.current,
                                                        );
                                                    }}
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                    }}
                                                    className="absolute inset-y-0 z-20 flex w-6 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center"
                                                >
                                                    <span className="flex h-full w-2.5 items-center justify-center rounded-l-sm bg-[var(--accent-color)] text-[var(--accent-text)]">
                                                        <span className="h-4 w-0.5 bg-current" />
                                                    </span>
                                                    {zoomDragState.isDragging && snappedRange ? (
                                                        <span
                                                            data-handle-time-pill="true"
                                                            className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-sm bg-[var(--accent-color)] px-1.5 py-0.5 text-[11px] font-bold leading-none tabular-nums text-[var(--accent-text)]"
                                                        >
                                                            {formatTimeHm(
                                                                snappedRange.startMs,
                                                                getLocalDayStartMs(
                                                                    snappedRange.startMs,
                                                                ),
                                                            )}
                                                        </span>
                                                    ) : null}
                                                </button>
                                            );
                                        })}

                                        {endHandles.map((range) => {
                                            const leftPct = Math.min(
                                                100,
                                                Math.max(
                                                    0,
                                                    ((range.endMs - dayStartMs) / DAY_MS) * 100,
                                                ),
                                            );
                                            const snappedRange = snappedRangeById.get(range.id);
                                            return (
                                                <button
                                                    key={`${range.id}-end`}
                                                    type="button"
                                                    aria-label="終了時刻ハンドルをドラッグ"
                                                    style={{ left: `${leftPct}%` }}
                                                    onPointerDown={(event) => {
                                                        event.stopPropagation();
                                                        event.preventDefault();
                                                        onStartHandleDrag(
                                                            range.id,
                                                            "end",
                                                            event.clientX,
                                                            event.clientY,
                                                            calendarCanvasRef.current,
                                                        );
                                                    }}
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                    }}
                                                    className="absolute inset-y-0 z-20 flex w-6 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center"
                                                >
                                                    <span className="flex h-full w-2.5 items-center justify-center rounded-r-sm bg-[var(--accent-color)] text-[var(--accent-text)]">
                                                        <span className="h-4 w-0.5 bg-current" />
                                                    </span>
                                                    {zoomDragState.isDragging && snappedRange ? (
                                                        <span
                                                            data-handle-time-pill="true"
                                                            className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-sm bg-[var(--accent-color)] px-1.5 py-0.5 text-[11px] font-bold leading-none tabular-nums text-[var(--accent-text)]"
                                                        >
                                                            {formatTimeHm(
                                                                snappedRange.endMs,
                                                                getLocalDayStartMs(
                                                                    snappedRange.endMs - 1,
                                                                ),
                                                            )}
                                                        </span>
                                                    ) : null}
                                                </button>
                                            );
                                        })}
                                        {isToolbarOwner && activeToolbarRange ? (
                                            <div
                                                key={activeToolbarRange.id}
                                                data-selection-toolbar="true"
                                                style={{ left: `${toolbarCenterPct}%` }}
                                                onPointerDown={(event) => {
                                                    event.stopPropagation();
                                                }}
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                }}
                                                onKeyDown={(event) => {
                                                    event.stopPropagation();
                                                }}
                                                className={cn(
                                                    "absolute top-full z-40 mt-2 -translate-x-1/2 transition-all duration-150 ease-out",
                                                    zoomDragState.isDragging
                                                        ? "pointer-events-none scale-90 opacity-0"
                                                        : "pointer-events-auto scale-100 opacity-100",
                                                )}
                                            >
                                                <div className="inline-flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        aria-label="空いてる"
                                                        style={{
                                                            animation:
                                                                "toolbar-item-pop 280ms cubic-bezier(0.34, 1.56, 0.64, 1) 0ms both",
                                                        }}
                                                        onClick={() => onApplySchedule("available")}
                                                        className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500 text-white transition-transform duration-150 ease-out hover:scale-105 hover:opacity-90 active:scale-95"
                                                    >
                                                        <Check className="h-5 w-5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        aria-label="空いてない"
                                                        style={{
                                                            animation:
                                                                "toolbar-item-pop 280ms cubic-bezier(0.34, 1.56, 0.64, 1) 45ms both",
                                                        }}
                                                        onClick={() =>
                                                            onApplySchedule("unavailable")
                                                        }
                                                        className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-500 text-white transition-transform duration-150 ease-out hover:scale-105 hover:opacity-90 active:scale-95"
                                                    >
                                                        <X className="h-5 w-5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        aria-label="確定"
                                                        style={{
                                                            animation:
                                                                "toolbar-item-pop 280ms cubic-bezier(0.34, 1.56, 0.64, 1) 90ms both",
                                                        }}
                                                        onClick={onApplyMarkup}
                                                        className="flex h-11 w-11 items-center justify-center rounded-full bg-sky-500 text-white transition-transform duration-150 ease-out hover:scale-105 hover:opacity-90 active:scale-95"
                                                    >
                                                        <Pin className="h-5 w-5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        aria-label="消去"
                                                        style={{
                                                            animation:
                                                                "toolbar-item-pop 280ms cubic-bezier(0.34, 1.56, 0.64, 1) 135ms both",
                                                        }}
                                                        onClick={onClearRangeSchedule}
                                                        className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--text-primary)] transition-transform duration-150 ease-out hover:scale-105 hover:opacity-80 active:scale-95"
                                                    >
                                                        <Eraser className="h-5 w-5" />
                                                    </button>
                                                </div>
                                            </div>
                                        ) : null}
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                ))}
            </div>

            <div className="mt-6 flex justify-center">
                <button
                    type="button"
                    onClick={onLoadMoreMonths}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-base)] px-5 py-2.5 text-xs font-semibold text-[var(--text-primary)] backdrop-blur-md transition-colors hover:bg-[var(--surface-elevated)]"
                >
                    <ChevronDown className="h-4 w-4" />
                    さらに3ヶ月表示
                </button>
            </div>
        </main>
    );
};
