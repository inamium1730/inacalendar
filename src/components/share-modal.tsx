import { Check, Copy, Share2, X } from "lucide-react";
import { useRef, useState } from "react";
import { RECOMMENDED_MAX_URL_LENGTH } from "../constants/protocol.ts";
import { useSlideDrawer } from "../hooks/use-slide-drawer.ts";
import { cn } from "../lib/cn.ts";

/** 共有モーダルのProps */
export interface ShareModalProps {
    isOpen: boolean;
    calendarTitle: string;
    shareUrl: string;
    onClose: () => void;
    onNotifySuccess: (message: string) => void;
    onNotifyError: (message: string) => void;
}

/**
 * 共有ボタンを押した際に右スライドインで開く、MaterialデザインのDiscord記法コピー＆容量リングメータ画面。
 */
export const ShareModal = ({
    isOpen,
    calendarTitle,
    shareUrl,
    onClose,
    onNotifySuccess,
    onNotifyError,
}: ShareModalProps) => {
    const panelRef = useRef<HTMLElement | null>(null);
    const { isRendered, isVisible } = useSlideDrawer(isOpen, panelRef);
    const [isCopied, setIsCopied] = useState<boolean>(false);

    if (!isRendered) {
        return null;
    }

    const payloadBytes = new TextEncoder().encode(shareUrl).length;
    const megabytesLabel = `${(payloadBytes / (1024 * 1024)).toFixed(4)}MB`;
    const ratio = Math.min(1, shareUrl.length / RECOMMENDED_MAX_URL_LENGTH);
    const radius = 48;
    const circumference = 2 * Math.PI * radius;
    const dashOffset = circumference * (1 - ratio);
    const isNearLimit = ratio > 0.85;

    const handleCopyDiscord = async (): Promise<void> => {
        const discordMarkdown = `[${calendarTitle}](<${shareUrl}>)`;
        try {
            await navigator.clipboard.writeText(discordMarkdown);
            setIsCopied(true);
            window.setTimeout(() => setIsCopied(false), 1800);
            onNotifySuccess("Discord記法でコピーしました。");
        } catch {
            onNotifyError("クリップボードへのコピーに失敗しました。");
        }
    };

    return (
        <>
            <div
                aria-hidden="true"
                style={{
                    transitionTimingFunction: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",
                }}
                className={cn(
                    "fixed inset-0 z-50 bg-black/50 transition-opacity duration-[160ms]",
                    isVisible ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
                )}
                onClick={onClose}
                onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        onClose();
                    }
                }}
            />
            <aside
                ref={panelRef}
                aria-label="共有"
                onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        onClose();
                    }
                }}
                style={{
                    transitionTimingFunction: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",
                    transform: isVisible ? "translate3d(0, 0, 0)" : "translate3d(100%, 0, 0)",
                    willChange: "transform",
                }}
                className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col rounded-l-2xl bg-[var(--surface-elevated)] p-4 text-[var(--text-primary)] transition-transform duration-[160ms]"
            >
                <div className="mb-4 flex items-center justify-between px-1 py-1">
                    <div className="flex items-center gap-2">
                        <Share2 className="h-5 w-5 text-[var(--text-primary)]" />
                        <h2 className="text-base font-bold text-[var(--text-primary)]">共有</h2>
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

                <div className="flex flex-1 flex-col items-center justify-center gap-6 rounded-2xl bg-[var(--day-cell-bg)] p-6">
                    <div className="relative flex h-32 w-32 items-center justify-center">
                        <svg
                            aria-hidden="true"
                            viewBox="0 0 120 120"
                            className="h-full w-full -rotate-90"
                        >
                            <circle
                                cx="60"
                                cy="60"
                                r={radius}
                                fill="none"
                                stroke="var(--surface-muted)"
                                strokeWidth="10"
                            />
                            <circle
                                cx="60"
                                cy="60"
                                r={radius}
                                fill="none"
                                stroke={isNearLimit ? "#f59e0b" : "var(--accent-color)"}
                                strokeWidth="10"
                                strokeLinecap="round"
                                strokeDasharray={circumference}
                                strokeDashoffset={dashOffset}
                                className="transition-[stroke-dashoffset] duration-300 ease-out"
                            />
                        </svg>
                        <span
                            data-share-capacity="true"
                            className="absolute text-xs font-bold tabular-nums text-[var(--text-primary)]"
                        >
                            {megabytesLabel}
                        </span>
                    </div>

                    <button
                        type="button"
                        onClick={() => void handleCopyDiscord()}
                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-color)] px-6 text-sm font-semibold text-[var(--accent-text)] transition-opacity hover:opacity-90"
                    >
                        {isCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                        <span>コピー</span>
                    </button>
                </div>
            </aside>
        </>
    );
};
