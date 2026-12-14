/** 予定区間の種別 */
export type IntervalKind = "available" | "unavailable";

/** 15分単位境界に正規化された予定区間（絶対エポックミリ秒） */
export interface TimeInterval {
    type: IntervalKind;
    startMs: number;
    endMs: number;
}

/** メンバー単位の予定リスト */
export interface MemberSchedule {
    discordId: string;
    intervals: TimeInterval[];
}

/** 確定マークアップ区間（絶対エポックミリ秒） */
export interface MarkupInterval {
    startMs: number;
    endMs: number;
}

/** アプリケーションメモリ上のカレンダー全体データ */
export interface CalendarData {
    title: string;
    members: MemberSchedule[];
    markups: MarkupInterval[];
}

/** ヒートマップ集計の15分スロット情報 */
export interface HeatmapSlot {
    startMs: number;
    endMs: number;
    availableIds: string[];
    unavailableIds: string[];
    availableRatio: number;
}

/** 全員一致で集まれる候補区間 */
export interface PickupCandidate {
    startMs: number;
    endMs: number;
    memberIds: string[];
}

/** カレンダーマージ時の競合解決方針 */
export type MergeStrategy = "prefer-incoming" | "prefer-base" | "strict";

/** 個別競合に対するユーザーの選択 */
export type ConflictChoice = "base" | "incoming";

/** 同一メンバー・同一時間帯で発生した競合情報 */
export interface MergeConflictItem {
    id: string;
    discordId: string;
    startMs: number;
    endMs: number;
    baseType: IntervalKind;
    incomingType: IntervalKind;
}

/** カレンダーマージ実行結果 */
export interface MergeResult {
    merged: CalendarData;
    addedMembersCount: number;
    updatedMembersCount: number;
    addedMarkupsCount: number;
}

/** UI通知用のトーストメッセージ */
export interface ToastMessage {
    id: string;
    kind: "info" | "success" | "error";
    text: string;
}
