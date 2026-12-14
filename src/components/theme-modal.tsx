import { Palette, RotateCcw, X } from "lucide-react";
import {
    DEFAULT_DARK_THEME,
    DEFAULT_LIGHT_THEME,
    THEME_PRESETS,
} from "../constants/theme-presets.ts";
import { cn } from "../lib/cn.ts";
import type { SurfaceTone, ThemeConfig, ThemeMode } from "../types/user.ts";

/** カスタムテーマ設定モーダルのProps */
export interface ThemeModalProps {
    isOpen: boolean;
    theme: ThemeConfig;
    onChangeTheme: (nextTheme: ThemeConfig) => void;
    onResetToSystem: () => void;
    onClose: () => void;
}

const buildPreviewBackground = (theme: ThemeConfig): string => {
    if (theme.mode === "solid" || theme.colors.length < 2) {
        return theme.colors[0] ?? DEFAULT_DARK_THEME.colors[0] ?? "#1e1f22";
    }
    return `linear-gradient(${theme.angleDeg}deg, ${theme.colors.join(", ")})`;
};

/**
 * 単色および2〜3色グラデーションをカスタマイズできるフラット＆マットテーマ設定モーダル。
 */
export const ThemeModal = ({
    isOpen,
    theme,
    onChangeTheme,
    onResetToSystem,
    onClose,
}: ThemeModalProps) => {
    if (!isOpen) {
        return null;
    }

    const updateColorAt = (index: number, color: string): void => {
        const nextColors = [...theme.colors];
        nextColors[index] = color;
        onChangeTheme({
            ...theme,
            id: "custom",
            name: "カスタム",
            colors: nextColors,
        });
    };

    const setColorStopCount = (count: 1 | 2 | 3): void => {
        const mode: ThemeMode = count === 1 ? "solid" : "gradient";
        const baseColor = theme.colors[0] ?? DEFAULT_LIGHT_THEME.colors[0] ?? "#f1f5f9";
        const secondColor = theme.colors[1] ?? "#3b3e79";
        const thirdColor = theme.colors[2] ?? "#5865f2";

        const nextColors =
            count === 1
                ? [baseColor]
                : count === 2
                  ? [baseColor, secondColor]
                  : [baseColor, secondColor, thirdColor];

        onChangeTheme({
            ...theme,
            id: "custom",
            name: "カスタム",
            mode,
            colors: nextColors,
        });
    };

    const setSurfaceTone = (surfaceTone: SurfaceTone): void => {
        onChangeTheme({
            ...theme,
            id: "custom",
            name: "カスタム",
            surfaceTone,
        });
    };

    const colorCount = theme.mode === "solid" ? 1 : theme.colors.length >= 3 ? 3 : 2;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
            onClick={onClose}
            onKeyDown={(event) => {
                if (event.key === "Escape") {
                    onClose();
                }
            }}
        >
            <div
                className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-elevated)] p-5"
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
            >
                <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Palette className="h-5 w-5 text-[var(--accent-color)]" />
                        <h2 className="text-base font-bold text-[var(--text-primary)]">
                            カラーテーマ設定
                        </h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="閉じる"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--surface-border)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                <div className="mb-4">
                    <p className="mb-2 text-xs font-medium text-[var(--text-secondary)]">
                        プリセット（マット＆グラデーション）
                    </p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {THEME_PRESETS.map((preset) => {
                            const isActive = theme.id === preset.id;
                            return (
                                <button
                                    key={preset.id}
                                    type="button"
                                    onClick={() => onChangeTheme(preset)}
                                    className={cn(
                                        "flex items-center gap-2 rounded-xl border p-2 text-left transition-colors",
                                        isActive
                                            ? "border-[var(--accent-color)] bg-[var(--accent-color)]/15"
                                            : "border-[var(--surface-border)] bg-[var(--surface-base)] hover:bg-[var(--surface-muted)]",
                                    )}
                                >
                                    <span
                                        className="h-6 w-6 shrink-0 rounded-md border border-[var(--surface-border)]"
                                        style={{ background: buildPreviewBackground(preset) }}
                                    />
                                    <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                                        {preset.name}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="mb-4 space-y-3 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-base)] p-3.5">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                            背景構成（単色 / 2色 / 3色）
                        </span>
                        <div className="flex gap-1">
                            {([1, 2, 3] as const).map((count) => (
                                <button
                                    key={count}
                                    type="button"
                                    onClick={() => setColorStopCount(count)}
                                    className={cn(
                                        "rounded-md border px-2.5 py-1 text-xs font-semibold",
                                        colorCount === count
                                            ? "border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-text)]"
                                            : "border-[var(--surface-border)] bg-[var(--surface-muted)] text-[var(--text-secondary)]",
                                    )}
                                >
                                    {count === 1 ? "単色" : `${count}色`}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        {([1, 2, 3] as const).slice(0, colorCount).map((stopNumber) => {
                            const stopColor = theme.colors[stopNumber - 1] ?? "#5865f2";
                            return (
                                <label
                                    key={stopNumber}
                                    className="flex items-center gap-1.5 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                                >
                                    <span>色{stopNumber}</span>
                                    <input
                                        type="color"
                                        value={stopColor}
                                        onChange={(event) =>
                                            updateColorAt(stopNumber - 1, event.target.value)
                                        }
                                        className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
                                    />
                                </label>
                            );
                        })}

                        <label className="flex items-center gap-1.5 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]">
                            <span>アクセント</span>
                            <input
                                type="color"
                                value={theme.accentColor}
                                onChange={(event) =>
                                    onChangeTheme({
                                        ...theme,
                                        id: "custom",
                                        name: "カスタム",
                                        accentColor: event.target.value,
                                    })
                                }
                                className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
                            />
                        </label>
                    </div>

                    {colorCount > 1 ? (
                        <div>
                            <div className="mb-1 flex justify-between text-xs text-[var(--text-secondary)]">
                                <span>グラデーション角度</span>
                                <span className="tabular-nums">{theme.angleDeg}°</span>
                            </div>
                            <input
                                type="range"
                                min={0}
                                max={360}
                                value={theme.angleDeg}
                                onChange={(event) =>
                                    onChangeTheme({
                                        ...theme,
                                        id: "custom",
                                        name: "カスタム",
                                        angleDeg: Number(event.target.value),
                                    })
                                }
                                className="w-full accent-[var(--accent-color)]"
                            />
                        </div>
                    ) : null}

                    <div className="flex items-center justify-between pt-1">
                        <span className="text-xs font-medium text-[var(--text-secondary)]">
                            パネル基調トーン
                        </span>
                        <div className="flex gap-1">
                            <button
                                type="button"
                                onClick={() => setSurfaceTone("light")}
                                className={cn(
                                    "rounded-md border px-2.5 py-1 text-xs font-medium",
                                    theme.surfaceTone === "light"
                                        ? "border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-text)]"
                                        : "border-[var(--surface-border)] bg-[var(--surface-muted)] text-[var(--text-secondary)]",
                                )}
                            >
                                ライト
                            </button>
                            <button
                                type="button"
                                onClick={() => setSurfaceTone("dark")}
                                className={cn(
                                    "rounded-md border px-2.5 py-1 text-xs font-medium",
                                    theme.surfaceTone === "dark"
                                        ? "border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-text)]"
                                        : "border-[var(--surface-border)] bg-[var(--surface-muted)] text-[var(--text-secondary)]",
                                )}
                            >
                                ダーク
                            </button>
                        </div>
                    </div>
                </div>

                <div className="flex items-center justify-between">
                    <button
                        type="button"
                        onClick={onResetToSystem}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-muted)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                        <RotateCcw className="h-3.5 w-3.5" />
                        OS設定に戻す
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-xl border border-[var(--accent-color)] bg-[var(--accent-color)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)]"
                    >
                        完了
                    </button>
                </div>
            </div>
        </div>
    );
};
