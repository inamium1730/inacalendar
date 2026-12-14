import { GitMerge, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSlideDrawer } from "../hooks/use-slide-drawer.ts";
import { applyMergeWithResolutions, detectCalendarConflicts } from "../lib/calendar-merger.ts";
import { cn } from "../lib/cn.ts";
import { CodecError } from "../lib/errors.ts";
import { formatDateTimeRange } from "../lib/time-utils.ts";
import { decodeCalendarData, extractDataParamFromInput } from "../lib/url-codec.ts";
import type {
    CalendarData,
    ConflictChoice,
    IntervalKind,
    MergeConflictItem,
} from "../types/calendar.ts";
import type { UserProfile } from "../types/user.ts";

/** マージモーダルのProps */
export interface MergeModalProps {
    isOpen: boolean;
    currentCalendar: CalendarData;
    profiles: Readonly<Record<string, UserProfile>>;
    onClose: () => void;
    onMergeSuccess: (nextCalendar: CalendarData, summaryText: string) => void;
    onNotifyError: (message: string) => void;
}

const formatKindLabel = (kind: IntervalKind): string => {
    return kind === "available" ? "空いてる" : "空いてない";
};

/**
 * Discordリンクからカレンダーを認識・タイトル表示し、重複発生時は1件ずつ確認するMaterialマージポップアップ。
 */
export const MergeModal = ({
    isOpen,
    currentCalendar,
    profiles,
    onClose,
    onMergeSuccess,
    onNotifyError,
}: MergeModalProps) => {
    const panelRef = useRef<HTMLDialogElement | null>(null);
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const { isRendered, isVisible } = useSlideDrawer(isOpen, panelRef, 240);
    const decodeSeqRef = useRef<number>(0);

    const [rawInput, setRawInput] = useState<string>("");
    const [recognizedCalendar, setRecognizedCalendar] = useState<CalendarData | null>(null);
    const [decodeError, setDecodeError] = useState<string | null>(null);
    const [conflicts, setConflicts] = useState<MergeConflictItem[]>([]);
    const [conflictIndex, setConflictIndex] = useState<number>(0);
    const [resolutions, setResolutions] = useState<Record<string, ConflictChoice>>({});

    const resizeTextarea = (): void => {
        const el = textareaRef.current;
        if (!el) {
            return;
        }
        el.style.height = "auto";
        el.style.height = `${Math.min(220, Math.max(44, el.scrollHeight))}px`;
    };

    useEffect(() => {
        if (!isOpen) {
            const timerId = window.setTimeout(() => {
                setRawInput("");
                setRecognizedCalendar(null);
                setDecodeError(null);
                setConflicts([]);
                setConflictIndex(0);
                setResolutions({});
            }, 250);
            return () => {
                window.clearTimeout(timerId);
            };
        }
        return undefined;
    }, [isOpen]);

    const resetRecognized = (): void => {
        decodeSeqRef.current += 1;
        setRawInput("");
        setRecognizedCalendar(null);
        setDecodeError(null);
        setConflicts([]);
        setConflictIndex(0);
        setResolutions({});
    };

    const handleInputChange = (nextText: string): void => {
        setRawInput(nextText);
        setRecognizedCalendar(null);
        setConflicts([]);
        setConflictIndex(0);
        setResolutions({});
        window.requestAnimationFrame(resizeTextarea);

        const trimmed = nextText.trim();
        if (!trimmed) {
            setDecodeError(null);
            return;
        }

        const seq = decodeSeqRef.current + 1;
        decodeSeqRef.current = seq;
        try {
            const payload = extractDataParamFromInput(trimmed);
            void decodeCalendarData(payload)
                .then((decoded) => {
                    if (decodeSeqRef.current !== seq) {
                        return;
                    }
                    setRecognizedCalendar(decoded);
                    setDecodeError(null);
                })
                .catch((error: unknown) => {
                    if (decodeSeqRef.current !== seq) {
                        return;
                    }
                    setRecognizedCalendar(null);
                    setDecodeError(
                        error instanceof CodecError
                            ? error.message
                            : "データの読み取りに失敗しました。",
                    );
                });
        } catch (error) {
            if (decodeSeqRef.current !== seq) {
                return;
            }
            setRecognizedCalendar(null);
            setDecodeError(
                error instanceof CodecError ? error.message : "Discord共有リンクを認識できません。",
            );
        }
    };

    if (!isRendered) {
        return null;
    }

    const finalizeMerge = (
        incoming: CalendarData,
        finalResolutions: Readonly<Record<string, ConflictChoice>>,
    ): void => {
        try {
            const result = applyMergeWithResolutions(currentCalendar, incoming, finalResolutions);
            const summary = `マージ完了: 新規${result.addedMembersCount}人 / 更新${result.updatedMembersCount}人 / 確定+${result.addedMarkupsCount}件`;
            onMergeSuccess(result.merged, summary);
            onClose();
        } catch {
            onNotifyError("マージ処理中に予期しないエラーが発生しました。");
        }
    };

    const handleStartMerge = (): void => {
        if (!recognizedCalendar) {
            return;
        }
        const detected = detectCalendarConflicts(currentCalendar, recognizedCalendar);
        if (detected.length === 0) {
            finalizeMerge(recognizedCalendar, {});
            return;
        }
        setConflicts(detected);
        setConflictIndex(0);
        setResolutions({});
    };

    const activeConflict = conflicts[conflictIndex] ?? null;

    const handleResolveCurrentConflict = (choice: ConflictChoice): void => {
        if (!recognizedCalendar || !activeConflict) {
            return;
        }
        const nextResolutions: Record<string, ConflictChoice> = {
            ...resolutions,
            [activeConflict.id]: choice,
        };
        if (conflictIndex + 1 < conflicts.length) {
            setResolutions(nextResolutions);
            setConflictIndex(conflictIndex + 1);
            return;
        }
        finalizeMerge(recognizedCalendar, nextResolutions);
    };

    const conflictMemberName = activeConflict
        ? (profiles[activeConflict.discordId]?.displayName ??
          `メンバー (${activeConflict.discordId.slice(-4)})`)
        : "";

    return (
        <div
            className={cn(
                "fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 transition-opacity duration-200 ease-out",
                isVisible ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
            )}
            onClick={onClose}
            onKeyDown={(event) => {
                if (event.key === "Escape") {
                    onClose();
                }
            }}
        >
            <dialog
                open
                ref={panelRef}
                aria-modal="true"
                aria-label="マージ"
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
                className={cn(
                    "relative m-0 w-full max-w-md rounded-2xl border-0 bg-[var(--surface-elevated)] p-5 text-[var(--text-primary)] transition-all ease-out",
                    isVisible
                        ? "scale-100 opacity-100 delay-0 duration-200"
                        : "scale-95 opacity-0 delay-[50ms] duration-[180ms]",
                )}
            >
                <div
                    className={cn(
                        "transition-opacity ease-out",
                        isVisible
                            ? "opacity-100 delay-[70ms] duration-150"
                            : "opacity-0 delay-0 duration-100",
                    )}
                >
                    <div className="mb-4 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <GitMerge className="h-5 w-5 text-[var(--text-primary)]" />
                            <h2 className="text-base font-bold text-[var(--text-primary)]">
                                マージ
                            </h2>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="閉じる"
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-transparent text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--text-primary)]/10"
                        >
                            <X className="h-5 w-5" />
                        </button>
                    </div>

                    {activeConflict ? (
                        <div data-merge-conflict="true" className="space-y-4">
                            <div className="rounded-2xl bg-[var(--day-cell-bg)] p-4">
                                <p className="text-[11px] font-bold text-[var(--text-secondary)] tabular-nums">
                                    重複の確認 ({conflictIndex + 1} / {conflicts.length})
                                </p>
                                <p className="mt-1 text-sm font-bold text-[var(--text-primary)]">
                                    {conflictMemberName}
                                </p>
                                <p className="mt-0.5 text-xs font-medium tabular-nums text-[var(--text-secondary)]">
                                    {formatDateTimeRange(
                                        activeConflict.startMs,
                                        activeConflict.endMs,
                                    )}
                                </p>

                                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                                    <div className="rounded-xl bg-[var(--surface-muted)] p-2.5">
                                        <p className="text-[10px] text-[var(--text-secondary)]">
                                            現在の予定
                                        </p>
                                        <p className="mt-0.5 font-bold text-[var(--text-primary)]">
                                            {formatKindLabel(activeConflict.baseType)}
                                        </p>
                                    </div>
                                    <div className="rounded-xl bg-[var(--surface-muted)] p-2.5">
                                        <p className="text-[10px] text-[var(--text-secondary)]">
                                            取り込む予定
                                        </p>
                                        <p className="mt-0.5 font-bold text-[var(--text-primary)]">
                                            {formatKindLabel(activeConflict.incomingType)}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-col gap-2">
                                <button
                                    type="button"
                                    onClick={() => handleResolveCurrentConflict("base")}
                                    className="inline-flex h-10 w-full items-center justify-center rounded-full bg-[var(--surface-muted)] px-4 text-xs font-bold text-[var(--text-primary)] transition-opacity hover:opacity-85"
                                >
                                    現在の予定を残す（{formatKindLabel(activeConflict.baseType)}）
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleResolveCurrentConflict("incoming")}
                                    className="inline-flex h-10 w-full items-center justify-center rounded-full bg-[var(--accent-color)] px-4 text-xs font-bold text-[var(--accent-text)] transition-opacity hover:opacity-90"
                                >
                                    取り込む予定で上書き（
                                    {formatKindLabel(activeConflict.incomingType)}）
                                </button>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="mb-4 rounded-2xl bg-[var(--day-cell-bg)] p-3.5">
                                <label
                                    htmlFor="merge-discord-input"
                                    className="mb-2 block text-xs font-medium text-[var(--text-secondary)]"
                                >
                                    マージするカレンダー
                                </label>

                                {recognizedCalendar ? (
                                    <div
                                        data-recognized-chip="true"
                                        className="flex min-h-12 items-center justify-between gap-2 rounded-xl bg-[var(--surface-muted)] px-3.5 py-2.5"
                                    >
                                        <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                                            {recognizedCalendar.title}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={resetRecognized}
                                            aria-label="取り込み候補をキャンセル"
                                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-transparent text-[var(--text-primary)] transition-colors hover:bg-[var(--text-primary)]/10"
                                        >
                                            <X className="h-4 w-4" />
                                        </button>
                                    </div>
                                ) : (
                                    <textarea
                                        ref={textareaRef}
                                        id="merge-discord-input"
                                        rows={1}
                                        value={rawInput}
                                        onChange={(event) => handleInputChange(event.target.value)}
                                        placeholder="ここにカレンダーをペースト..."
                                        className="w-full resize-none overflow-y-auto rounded-xl bg-[var(--surface-muted)] p-3 text-xs leading-relaxed tabular-nums text-[var(--text-primary)] outline-none"
                                    />
                                )}

                                {decodeError ? (
                                    <p className="mt-2 text-[11px] font-medium text-rose-400">
                                        {decodeError}
                                    </p>
                                ) : null}
                            </div>

                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="rounded-full bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                >
                                    キャンセル
                                </button>
                                <button
                                    type="button"
                                    disabled={!recognizedCalendar}
                                    onClick={handleStartMerge}
                                    className="rounded-full bg-[var(--accent-color)] px-5 py-2 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-45"
                                >
                                    取り込む
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </dialog>
        </div>
    );
};
