import { Menu, Share2, X } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { DEFAULT_CALENDAR_TITLE } from "../constants/protocol.ts";
import { cn } from "../lib/cn.ts";

/** ヘッダーコンポーネントのProps */
export interface AppHeaderProps {
    title: string;
    isSelectionMode: boolean;
    selectedDayCount: number;
    onTitleCommit: (nextTitle: string) => void;
    onOpenMenu: () => void;
    onOpenPickup: () => void;
    onOpenShare: () => void;
    onCancelSelection: () => void;
}

/**
 * 上部固定のフラット＆マットヘッダー。左側にメニューボタンとタイトル、右側に4芒星候補ボタンと共有ボタンを配置する。
 */
export const AppHeader = ({
    title,
    isSelectionMode,
    selectedDayCount,
    onTitleCommit,
    onOpenMenu,
    onOpenPickup,
    onOpenShare,
    onCancelSelection,
}: AppHeaderProps) => {
    const [isEditingTitle, setIsEditingTitle] = useState<boolean>(false);
    const [draftTitle, setDraftTitle] = useState<string>(title);
    const inputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        if (!isEditingTitle) {
            setDraftTitle(title);
        }
    }, [isEditingTitle, title]);

    useEffect(() => {
        if (isEditingTitle && inputRef.current) {
            inputRef.current.focus();
            inputRef.current.select();
        }
    }, [isEditingTitle]);

    const commitTitle = (): void => {
        const trimmed = draftTitle.trim() || DEFAULT_CALENDAR_TITLE;
        setIsEditingTitle(false);
        setDraftTitle(trimmed);
        if (trimmed !== title) {
            onTitleCommit(trimmed);
        }
    };

    const handleTitleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
        if (event.key === "Enter") {
            commitTitle();
        } else if (event.key === "Escape") {
            setDraftTitle(title);
            setIsEditingTitle(false);
        }
    };

    return (
        <header
            className={cn(
                "sticky top-0 z-40 backdrop-blur-md transition-colors duration-300 ease-out",
                isSelectionMode
                    ? "bg-[var(--accent-color)] text-[var(--accent-text)]"
                    : "bg-[var(--surface-elevated)] text-[var(--text-primary)]",
            )}
        >
            {isSelectionMode ? (
                <div
                    key="selection"
                    className="mx-auto flex h-14 max-w-6xl animate-[header-content-enter_240ms_ease-out_both] items-center gap-2.5 px-3 sm:px-5"
                >
                    <button
                        type="button"
                        onClick={onCancelSelection}
                        aria-label="選択を解除"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--accent-text)] transition-opacity duration-150 hover:opacity-75"
                    >
                        <X className="h-5 w-5" />
                    </button>
                    <p className="truncate text-sm font-semibold tabular-nums text-[var(--accent-text)]">
                        {selectedDayCount}日を選択中
                    </p>
                </div>
            ) : (
                <div
                    key="normal"
                    className="mx-auto flex h-14 max-w-6xl animate-[header-content-enter_240ms_ease-out_both] items-center justify-between gap-2 px-3 sm:px-5"
                >
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <button
                            type="button"
                            onClick={onOpenMenu}
                            title="メニュー"
                            aria-label="メニューを開く"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-transparent text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--text-primary)]/10"
                        >
                            <Menu className="h-5 w-5" />
                        </button>

                        {isEditingTitle ? (
                            <input
                                ref={inputRef}
                                type="text"
                                value={draftTitle}
                                maxLength={80}
                                onChange={(event) => setDraftTitle(event.target.value)}
                                onBlur={commitTitle}
                                onKeyDown={handleTitleKeyDown}
                                aria-label="カレンダー名"
                                className="w-full max-w-md rounded-lg bg-[var(--surface-muted)] px-2.5 py-1 text-base font-bold text-[var(--text-primary)] outline-none sm:text-lg"
                            />
                        ) : (
                            <button
                                type="button"
                                onClick={() => setIsEditingTitle(true)}
                                title="クリックしてタイトルを編集"
                                className="max-w-full truncate rounded-lg px-2 py-1 text-left text-base font-bold text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-muted)] sm:text-lg"
                            >
                                {title}
                            </button>
                        )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                        <button
                            type="button"
                            onClick={onOpenPickup}
                            title="全員が集まれる日"
                            aria-label="集まれる日候補"
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-transparent text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--text-primary)]/10"
                        >
                            <svg
                                aria-hidden="true"
                                viewBox="0 0 24 24"
                                className="h-5 w-5 fill-current"
                            >
                                <path d="M12 2L14.6 9.4L22 12L14.6 14.6L12 22L9.4 14.6L2 12L9.4 9.4Z" />
                            </svg>
                        </button>

                        <button
                            type="button"
                            onClick={onOpenShare}
                            title="Discord共有リンクをコピー"
                            aria-label="共有"
                            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--accent-color)] px-4 text-xs font-semibold text-[var(--accent-text)] transition-opacity hover:opacity-90"
                        >
                            <Share2 className="h-4 w-4" />
                            <span>共有</span>
                        </button>
                    </div>
                </div>
            )}
        </header>
    );
};
