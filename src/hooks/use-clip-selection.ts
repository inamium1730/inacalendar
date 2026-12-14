import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
    toggleDayInSelectionRanges,
    viewportToUnscaledPoint,
} from "../lib/selection-utils.ts";
import { ceilToQuarterHour, getLocalDayEndMs, getLocalDayStartMs } from "../lib/time-utils.ts";
import type { HandleSide, SelectionRange, ZoomDragState } from "../types/selection.ts";

interface DayCellSnapshot {
    dayMs: number;
    left: number;
    right: number;
    top: number;
    bottom: number;
    width: number;
}

interface ActiveDragSession {
    initialRanges: SelectionRange[];
    anchorRangeId: string;
    side: HandleSide;
    anchorInitialMs: number;
    dayCells: DayCellSnapshot[];
    canvasLeft0: number;
    canvasWidth0: number;
    initialScrollY: number;
    grabOffsetPx: number;
    clientX: number;
    clientY: number;
    holdAnchorX: number;
    holdAnchorY: number;
    isZoomed: boolean;
    zoomProgress: number;
    translateX: number;
    originLocalX: number;
    panX: number;
    hasMovedAfterZoom: boolean;
    zoomTriggerClientX: number;
    zoomTriggerClientY: number;
    lastRawTargetMs: number;
    lastFocusDayMs: number | null;
    zoomLockedDayMs: number | null;
}

const createInitialZoomDragState = (): ZoomDragState => ({
    isDragging: false,
    activeRangeId: null,
    activeSide: null,
    isZoomed: false,
    zoomProgress: 0,
    translateX: 0,
    focusDayMs: null,
    snappedRanges: [],
});

const collectDayCells = (root: HTMLElement | Document): DayCellSnapshot[] => {
    const nodes = root.querySelectorAll("[data-day-ms]");
    const list: DayCellSnapshot[] = [];
    for (const node of nodes) {
        if (!(node instanceof HTMLElement)) {
            continue;
        }
        const raw = node.dataset.dayMs;
        if (!raw) {
            continue;
        }
        const dayMs = Number(raw);
        if (!Number.isFinite(dayMs)) {
            continue;
        }
        const rect = node.getBoundingClientRect();
        list.push({
            dayMs,
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            width: rect.width,
        });
    }
    return list;
};

const findTargetCell = (
    cells: readonly DayCellSnapshot[],
    ux: number,
    uy: number,
    scrollDeltaY: number,
): DayCellSnapshot | null => {
    const validCells = cells.filter((cell) => cell.width > 0);
    if (validCells.length === 0) {
        return null;
    }

    for (const cell of validCells) {
        const top = cell.top - scrollDeltaY;
        const bottom = cell.bottom - scrollDeltaY;
        if (ux >= cell.left && ux <= cell.right && uy >= top && uy <= bottom) {
            return cell;
        }
    }

    let closestRowCenterY = 0;
    let minVerticalDist = Number.POSITIVE_INFINITY;
    for (const cell of validCells) {
        const centerY = (cell.top + cell.bottom) / 2 - scrollDeltaY;
        const dist = Math.abs(uy - centerY);
        if (dist < minVerticalDist) {
            minVerticalDist = dist;
            closestRowCenterY = centerY;
        }
    }

    const rowCells = validCells
        .filter((cell) => {
            const centerY = (cell.top + cell.bottom) / 2 - scrollDeltaY;
            return Math.abs(centerY - closestRowCenterY) <= 12;
        })
        .sort((left, right) => left.left - right.left);

    if (rowCells.length === 0) {
        return null;
    }

    for (const cell of rowCells) {
        if (ux >= cell.left && ux <= cell.right) {
            return cell;
        }
    }

    let nearestCell = rowCells[0] ?? null;
    let minHorizontalDist = Number.POSITIVE_INFINITY;
    for (const cell of rowCells) {
        const dist = ux < cell.left ? cell.left - ux : ux - cell.right;
        if (dist < minHorizontalDist) {
            minHorizontalDist = dist;
            nearestCell = cell;
        }
    }
    return nearestCell;
};

/** クリップ・マルチカーソル範囲選択フックの入力パラメータ */
export interface UseClipSelectionOptions {
    canEdit: boolean;
    todayStartMs: number;
    nowMs: number;
    onBlockedAction: () => void;
}

/** クリップ・マルチカーソル範囲選択フックの戻り値 */
export interface UseClipSelectionResult {
    selectionRanges: SelectionRange[];
    activeRangeId: string | null;
    isSelectionMode: boolean;
    selectedDayCount: number;
    zoomDragState: ZoomDragState;
    selectDay: (dayStartMs: number) => void;
    toggleDay: (dayStartMs: number) => void;
    startDayLongPress: (dayStartMs: number, clientX: number, clientY: number) => void;
    updateDayLongPressMove: (clientX: number, clientY: number) => void;
    cancelDayLongPress: () => void;
    consumeSuppressedClick: () => boolean;
    startHandleDrag: (
        rangeId: string,
        side: HandleSide,
        clientX: number,
        clientY: number,
        canvasElement: HTMLElement | null,
    ) => void;
    clearSelection: () => void;
}

/**
 * 単一選択・マルチカーソル・連続つまみ追従・ホールド2倍ズーム・スナップアニメーションを統括するフック。
 */
export const useClipSelection = ({
    canEdit,
    todayStartMs,
    nowMs,
    onBlockedAction,
}: UseClipSelectionOptions): UseClipSelectionResult => {
    const [selectionRanges, setSelectionRanges] = useState<SelectionRange[]>([]);
    const [activeRangeId, setActiveRangeId] = useState<string | null>(null);
    const [zoomDragState, setZoomDragState] = useState<ZoomDragState>(createInitialZoomDragState);

    const rangesRef = useRef<SelectionRange[]>(selectionRanges);
    rangesRef.current = selectionRanges;

    const nextRangeIdRef = useRef<number>(0);
    const longPressTimerRef = useRef<number | null>(null);
    const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
    const holdZoomTimerRef = useRef<number | null>(null);
    const zoomInRafRef = useRef<number | null>(null);
    const panRafRef = useRef<number | null>(null);
    const releaseRafRef = useRef<number | null>(null);
    const dragMoveRafRef = useRef<number | null>(null);
    const suppressedClickUntilRef = useRef<number>(0);
    const dragRef = useRef<ActiveDragSession | null>(null);

    const minFutureMs = ceilToQuarterHour(nowMs);

    const createRangeId = useCallback((): string => {
        nextRangeIdRef.current += 1;
        return `clip-${nextRangeIdRef.current}`;
    }, []);

    const cancelAllRafs = useCallback((): void => {
        if (zoomInRafRef.current !== null) {
            window.cancelAnimationFrame(zoomInRafRef.current);
            zoomInRafRef.current = null;
        }
        if (panRafRef.current !== null) {
            window.cancelAnimationFrame(panRafRef.current);
            panRafRef.current = null;
        }
        if (releaseRafRef.current !== null) {
            window.cancelAnimationFrame(releaseRafRef.current);
            releaseRafRef.current = null;
        }
        if (dragMoveRafRef.current !== null) {
            window.cancelAnimationFrame(dragMoveRafRef.current);
            dragMoveRafRef.current = null;
        }
    }, []);

    const clearLongPressTimer = useCallback((): void => {
        if (longPressTimerRef.current !== null) {
            window.clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
        }
        longPressOriginRef.current = null;
    }, []);

    const clearHoldZoomTimer = useCallback((): void => {
        if (holdZoomTimerRef.current !== null) {
            window.clearTimeout(holdZoomTimerRef.current);
            holdZoomTimerRef.current = null;
        }
    }, []);

    const buildDayRange = useCallback(
        (dayStartMs: number): SelectionRange => {
            const dayEnd = getLocalDayEndMs(dayStartMs);
            const clampedStart = Math.max(dayStartMs, minFutureMs);
            const startMs = clampedStart < dayEnd ? clampedStart : dayStartMs;
            return { id: createRangeId(), startMs, endMs: dayEnd };
        },
        [createRangeId, minFutureMs],
    );

    const selectDay = useCallback(
        (dayStartMs: number): void => {
            if (dayStartMs < todayStartMs) {
                return;
            }
            clearLongPressTimer();
            if (!canEdit) {
                onBlockedAction();
                return;
            }
            cancelAllRafs();
            dragRef.current = null;
            setZoomDragState(createInitialZoomDragState());
            const nextRange = buildDayRange(dayStartMs);
            setActiveRangeId(nextRange.id);
            setSelectionRanges([nextRange]);
        },
        [buildDayRange, cancelAllRafs, canEdit, clearLongPressTimer, onBlockedAction, todayStartMs],
    );

    const toggleDay = useCallback(
        (dayStartMs: number): void => {
            if (dayStartMs < todayStartMs) {
                return;
            }
            clearLongPressTimer();
            if (!canEdit) {
                onBlockedAction();
                return;
            }
            cancelAllRafs();
            dragRef.current = null;
            setZoomDragState(createInitialZoomDragState());
            const dayEnd = getLocalDayEndMs(dayStartMs);
            const newRange = buildDayRange(dayStartMs);
            setSelectionRanges((prev) => {
                const next = toggleDayInSelectionRanges(
                    prev,
                    dayStartMs,
                    dayEnd,
                    newRange,
                    createRangeId,
                );
                const hasNew = next.some((range) => range.id === newRange.id);
                if (hasNew) {
                    setActiveRangeId(newRange.id);
                } else {
                    setActiveRangeId(next[next.length - 1]?.id ?? null);
                }
                return next;
            });
        },
        [
            buildDayRange,
            cancelAllRafs,
            canEdit,
            clearLongPressTimer,
            createRangeId,
            onBlockedAction,
            todayStartMs,
        ],
    );

    const startDayLongPress = useCallback(
        (dayStartMs: number, clientX: number, clientY: number): void => {
            if (dayStartMs < todayStartMs) {
                return;
            }
            clearLongPressTimer();
            longPressOriginRef.current = { x: clientX, y: clientY };
            longPressTimerRef.current = window.setTimeout(() => {
                longPressTimerRef.current = null;
                longPressOriginRef.current = null;
                if (!canEdit) {
                    onBlockedAction();
                    return;
                }
                suppressedClickUntilRef.current = Date.now() + 450;
                if (rangesRef.current.length > 0) {
                    toggleDay(dayStartMs);
                } else {
                    selectDay(dayStartMs);
                }
            }, 350);
        },
        [canEdit, clearLongPressTimer, onBlockedAction, selectDay, todayStartMs, toggleDay],
    );

    const updateDayLongPressMove = useCallback(
        (clientX: number, clientY: number): void => {
            const origin = longPressOriginRef.current;
            if (!origin) {
                return;
            }
            if (Math.hypot(clientX - origin.x, clientY - origin.y) > 8) {
                clearLongPressTimer();
            }
        },
        [clearLongPressTimer],
    );

    const cancelDayLongPress = useCallback((): void => {
        clearLongPressTimer();
    }, [clearLongPressTimer]);

    const consumeSuppressedClick = useCallback((): boolean => {
        if (Date.now() < suppressedClickUntilRef.current) {
            suppressedClickUntilRef.current = 0;
            return true;
        }
        return false;
    }, []);

    const syncDragView = useCallback(
        (drag: ActiveDragSession): void => {
            const scrollDeltaY = window.scrollY - drag.initialScrollY;
            const scaleX = computeZoomScaleX(drag.zoomProgress);
            const unscaled = viewportToUnscaledPoint(
                drag.clientX + drag.grabOffsetPx,
                drag.clientY,
                drag.canvasLeft0,
                drag.translateX,
                scaleX,
            );

            const cell =
                drag.isZoomed && drag.zoomLockedDayMs !== null
                    ? (drag.dayCells.find((item) => item.dayMs === drag.zoomLockedDayMs) ?? null)
                    : findTargetCell(drag.dayCells, unscaled.x, unscaled.y, scrollDeltaY);
            if (cell) {
                const maxRatio = drag.isZoomed ? 1 : 0.9999;
                const ratio = Math.min(
                    maxRatio,
                    Math.max(0, (unscaled.x - cell.left) / cell.width),
                );
                const dayEnd = getLocalDayEndMs(cell.dayMs);
                let rawTargetMs = cell.dayMs + ratio * (dayEnd - cell.dayMs);
                if (cell.dayMs < todayStartMs || rawTargetMs < minFutureMs) {
                    if (drag.side === "start") {
                        rawTargetMs = Math.max(rawTargetMs, minFutureMs);
                    }
                }
                drag.lastRawTargetMs = rawTargetMs;
                drag.lastFocusDayMs = cell.dayMs;
            }

            const deltaMs = drag.lastRawTargetMs - drag.anchorInitialMs;
            const nextRanges = applyContinuousDeltaToRanges(
                drag.initialRanges,
                drag.side,
                deltaMs,
                minFutureMs,
            );
            setSelectionRanges(mergeOverlappingSelectionRanges(nextRanges));

            const snappedRanges = computeSnappedRanges(
                drag.initialRanges,
                drag.anchorRangeId,
                drag.side,
                drag.lastRawTargetMs,
                drag.isZoomed,
                minFutureMs,
            );

            setZoomDragState({
                isDragging: true,
                activeRangeId: drag.anchorRangeId,
                activeSide: drag.side,
                isZoomed: drag.isZoomed,
                zoomProgress: drag.zoomProgress,
                translateX: drag.translateX,
                focusDayMs: drag.lastFocusDayMs,
                snappedRanges,
            });
        },
        [minFutureMs, todayStartMs],
    );

    const startPanLoop = useCallback((): void => {
        if (panRafRef.current !== null) {
            return;
        }
        let prevTime = performance.now();

        const step = (now: number): void => {
            const drag = dragRef.current;
            if (!drag || !drag.isZoomed) {
                panRafRef.current = null;
                return;
            }
            const dtSec = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
            prevTime = now;

            const viewportCenterX = window.innerWidth / 2;
            const edgeThreshold = 40;
            const isNearEdge =
                drag.clientX < edgeThreshold || drag.clientX > window.innerWidth - edgeThreshold;

            if (drag.hasMovedAfterZoom || isNearEdge) {
                const dxFromCenter = drag.clientX - viewportCenterX;
                const deadzone = window.innerWidth * 0.12;

                if (Math.abs(dxFromCenter) > deadzone) {
                    const excess = Math.abs(dxFromCenter) - deadzone;
                    const maxExcess = Math.max(1, viewportCenterX - deadzone);
                    const speed = 1400 * Math.min(1.5, excess / maxExcess);
                    const scaleX = computeZoomScaleX(drag.zoomProgress);
                    const nextPanX = drag.panX - Math.sign(dxFromCenter) * speed * dtSec;
                    const rawTx = drag.originLocalX * (1 - scaleX) + nextPanX;
                    const lockedCell =
                        drag.zoomLockedDayMs !== null
                            ? drag.dayCells.find((item) => item.dayMs === drag.zoomLockedDayMs)
                            : undefined;
                    const minTx = lockedCell
                        ? viewportCenterX -
                          drag.canvasLeft0 -
                          (lockedCell.right - drag.canvasLeft0) * scaleX
                        : viewportCenterX - drag.canvasLeft0 - drag.canvasWidth0 * scaleX;
                    const maxTx = lockedCell
                        ? viewportCenterX -
                          drag.canvasLeft0 -
                          (lockedCell.left - drag.canvasLeft0) * scaleX
                        : viewportCenterX - drag.canvasLeft0;
                    const clampedTx = Math.min(maxTx, Math.max(minTx, rawTx));
                    drag.panX = clampedTx - drag.originLocalX * (1 - scaleX);
                    drag.translateX = computeZoomOriginTranslateX(
                        drag.originLocalX,
                        scaleX,
                        drag.panX,
                    );
                    syncDragView(drag);
                }
            }

            panRafRef.current = window.requestAnimationFrame(step);
        };

        panRafRef.current = window.requestAnimationFrame(step);
    }, [syncDragView]);

    const triggerZoomIn = useCallback((): void => {
        const drag = dragRef.current;
        if (!drag || drag.isZoomed) {
            return;
        }
        const scaleX = computeZoomScaleX(drag.zoomProgress);
        const unscaled = viewportToUnscaledPoint(
            drag.clientX + drag.grabOffsetPx,
            drag.clientY,
            drag.canvasLeft0,
            drag.translateX,
            scaleX,
        );

        drag.originLocalX = unscaled.x - drag.canvasLeft0;
        drag.isZoomed = true;
        drag.zoomLockedDayMs = drag.lastFocusDayMs;
        drag.hasMovedAfterZoom = false;
        drag.zoomTriggerClientX = drag.clientX;
        drag.zoomTriggerClientY = drag.clientY;

        const startTime = performance.now();
        const durationMs = 260;

        const animateZoomIn = (now: number): void => {
            const active = dragRef.current;
            if (!active) {
                zoomInRafRef.current = null;
                return;
            }
            const t = Math.min(1, (now - startTime) / durationMs);
            active.zoomProgress = easeOutQuad(t);
            const currentScaleX = computeZoomScaleX(active.zoomProgress);
            active.translateX = computeZoomOriginTranslateX(
                active.originLocalX,
                currentScaleX,
                active.panX,
            );
            syncDragView(active);

            if (t < 1) {
                zoomInRafRef.current = window.requestAnimationFrame(animateZoomIn);
            } else {
                zoomInRafRef.current = null;
            }
        };

        zoomInRafRef.current = window.requestAnimationFrame(animateZoomIn);
        startPanLoop();
    }, [startPanLoop, syncDragView]);

    const scheduleHoldZoom = useCallback((): void => {
        clearHoldZoomTimer();
        holdZoomTimerRef.current = window.setTimeout(() => {
            holdZoomTimerRef.current = null;
            triggerZoomIn();
        }, 450);
    }, [clearHoldZoomTimer, triggerZoomIn]);

    const startHandleDrag = useCallback(
        (
            rangeId: string,
            side: HandleSide,
            clientX: number,
            clientY: number,
            canvasElement: HTMLElement | null,
        ): void => {
            if (!canEdit) {
                onBlockedAction();
                return;
            }
            const currentRanges = rangesRef.current;
            const anchor = currentRanges.find((range) => range.id === rangeId);
            if (!anchor) {
                return;
            }

            cancelAllRafs();
            clearHoldZoomTimer();

            const dayCells = collectDayCells(canvasElement ?? document);
            const canvasRect = canvasElement ? canvasElement.getBoundingClientRect() : null;
            const canvasLeft0 = canvasRect ? canvasRect.left : 0;
            const canvasWidth0 =
                canvasRect && canvasRect.width > 0 ? canvasRect.width : window.innerWidth;

            const anchorInitialMs = side === "start" ? anchor.startMs : anchor.endMs;
            const handleDayMs =
                side === "start"
                    ? getLocalDayStartMs(anchorInitialMs)
                    : getLocalDayStartMs(Math.max(anchor.startMs, anchorInitialMs - 1));

            let grabOffsetPx = 0;
            const handleCell = dayCells.find((cell) => cell.dayMs === handleDayMs);
            if (handleCell && handleCell.width > 0) {
                const ratio = (anchorInitialMs - handleDayMs) / DAY_MS;
                const handleScreenX = handleCell.left + ratio * handleCell.width;
                grabOffsetPx = Math.max(-14, Math.min(14, handleScreenX - clientX));
            }

            const session: ActiveDragSession = {
                initialRanges: currentRanges.map((range) => ({ ...range })),
                anchorRangeId: rangeId,
                side,
                anchorInitialMs,
                dayCells,
                canvasLeft0,
                canvasWidth0,
                initialScrollY: window.scrollY,
                grabOffsetPx,
                clientX,
                clientY,
                holdAnchorX: clientX,
                holdAnchorY: clientY,
                isZoomed: false,
                zoomProgress: 0,
                translateX: 0,
                originLocalX: 0,
                panX: 0,
                hasMovedAfterZoom: false,
                zoomTriggerClientX: clientX,
                zoomTriggerClientY: clientY,
                lastRawTargetMs: anchorInitialMs,
                lastFocusDayMs: handleDayMs,
                zoomLockedDayMs: null,
            };

            dragRef.current = session;
            setActiveRangeId(rangeId);
            setZoomDragState({
                isDragging: true,
                activeRangeId: rangeId,
                activeSide: side,
                isZoomed: false,
                zoomProgress: 0,
                translateX: 0,
                focusDayMs: handleDayMs,
                snappedRanges: currentRanges.map((range) => ({ ...range })),
            });
            scheduleHoldZoom();
        },
        [cancelAllRafs, canEdit, clearHoldZoomTimer, onBlockedAction, scheduleHoldZoom],
    );

    useEffect(() => {
        const handlePointerMove = (event: PointerEvent): void => {
            const drag = dragRef.current;
            if (!drag) {
                return;
            }
            event.preventDefault();
            drag.clientX = event.clientX;
            drag.clientY = event.clientY;

            if (!drag.isZoomed) {
                const movedFromHoldAnchor = Math.hypot(
                    event.clientX - drag.holdAnchorX,
                    event.clientY - drag.holdAnchorY,
                );
                if (movedFromHoldAnchor > 6) {
                    drag.holdAnchorX = event.clientX;
                    drag.holdAnchorY = event.clientY;
                    scheduleHoldZoom();
                }
            } else if (!drag.hasMovedAfterZoom) {
                const movedSinceZoom = Math.hypot(
                    event.clientX - drag.zoomTriggerClientX,
                    event.clientY - drag.zoomTriggerClientY,
                );
                if (movedSinceZoom > 3) {
                    drag.hasMovedAfterZoom = true;
                }
            }

            if (dragMoveRafRef.current === null) {
                dragMoveRafRef.current = window.requestAnimationFrame(() => {
                    dragMoveRafRef.current = null;
                    const active = dragRef.current;
                    if (active) {
                        syncDragView(active);
                    }
                });
            }
        };

        const handlePointerUp = (): void => {
            const drag = dragRef.current;
            if (!drag) {
                return;
            }
            dragRef.current = null;
            clearHoldZoomTimer();
            cancelAllRafs();
            suppressedClickUntilRef.current = Date.now() + 250;

            const fromRanges = rangesRef.current.map((range) => ({ ...range }));
            const toRanges = computeSnappedRanges(
                drag.initialRanges,
                drag.anchorRangeId,
                drag.side,
                drag.lastRawTargetMs,
                drag.isZoomed,
                minFutureMs,
            );
            const mergedToRanges = mergeOverlappingSelectionRanges(toRanges);
            setActiveRangeId((prevActive) => {
                if (prevActive && mergedToRanges.some((range) => range.id === prevActive)) {
                    return prevActive;
                }
                return mergedToRanges[mergedToRanges.length - 1]?.id ?? null;
            });

            setZoomDragState((prev) => ({
                ...prev,
                isDragging: false,
                activeRangeId: null,
                activeSide: null,
                isZoomed: false,
                snappedRanges: mergedToRanges,
            }));

            const fromZoomProgress = drag.zoomProgress;
            const fromTx = drag.translateX;
            const startTime = performance.now();
            const durationMs = 220;

            const animateRelease = (now: number): void => {
                const t = Math.min(1, (now - startTime) / durationMs);
                const snapProgress = easeInOutQuad(t);
                setSelectionRanges(
                    mergeOverlappingSelectionRanges(
                        interpolateRanges(fromRanges, toRanges, snapProgress),
                    ),
                );

                if (fromZoomProgress > 0) {
                    const zoomRemaining = 1 - easeOutQuad(t);
                    setZoomDragState({
                        isDragging: false,
                        activeRangeId: null,
                        activeSide: null,
                        isZoomed: false,
                        zoomProgress: fromZoomProgress * zoomRemaining,
                        translateX: fromTx * zoomRemaining,
                        focusDayMs: null,
                        snappedRanges: mergedToRanges,
                    });
                } else {
                    setZoomDragState({
                        ...createInitialZoomDragState(),
                        snappedRanges: mergedToRanges,
                    });
                }

                if (t < 1) {
                    releaseRafRef.current = window.requestAnimationFrame(animateRelease);
                } else {
                    releaseRafRef.current = null;
                    setSelectionRanges(mergedToRanges);
                    setZoomDragState(createInitialZoomDragState());
                }
            };

            releaseRafRef.current = window.requestAnimationFrame(animateRelease);
        };

        window.addEventListener("pointermove", handlePointerMove, { passive: false });
        window.addEventListener("pointerup", handlePointerUp);
        window.addEventListener("pointercancel", handlePointerUp);
        return () => {
            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", handlePointerUp);
            window.removeEventListener("pointercancel", handlePointerUp);
        };
    }, [cancelAllRafs, clearHoldZoomTimer, minFutureMs, scheduleHoldZoom, syncDragView]);

    useEffect(() => {
        return () => {
            clearLongPressTimer();
            clearHoldZoomTimer();
            cancelAllRafs();
        };
    }, [cancelAllRafs, clearHoldZoomTimer, clearLongPressTimer]);

    const clearSelection = useCallback((): void => {
        dragRef.current = null;
        clearLongPressTimer();
        clearHoldZoomTimer();
        cancelAllRafs();
        setSelectionRanges([]);
        setActiveRangeId(null);
        setZoomDragState(createInitialZoomDragState());
    }, [cancelAllRafs, clearHoldZoomTimer, clearLongPressTimer]);

    const selectedDayCount = useMemo(
        () => countUniqueSelectedDays(selectionRanges),
        [selectionRanges],
    );

    return {
        selectionRanges,
        activeRangeId,
        isSelectionMode: selectionRanges.length > 0,
        selectedDayCount,
        zoomDragState,
        selectDay,
        toggleDay,
        startDayLongPress,
        updateDayLongPressMove,
        cancelDayLongPress,
        consumeSuppressedClick,
        startHandleDrag,
        clearSelection,
    };
};
