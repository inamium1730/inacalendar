/** クリップハンドルのドラッグ対象側 */
export type HandleSide = "start" | "end";

/** 選択された日時区間（単一選択・マルチカーソル共通） */
export interface SelectionRange {
    id: string;
    startMs: number;
    endMs: number;
}

/** ドラッグ中の2倍ズームとスナップ定規の状態 */
export interface ZoomDragState {
    isDragging: boolean;
    activeRangeId: string | null;
    activeSide: HandleSide | null;
    isZoomed: boolean;
    zoomProgress: number;
    translateX: number;
    focusDayMs: number | null;
    snappedRanges: SelectionRange[];
}
