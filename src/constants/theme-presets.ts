import type { ThemeConfig } from "../types/user.ts";

/** テーマ設定を保存する localStorage キー */
export const THEME_STORAGE_KEY = "inacalendar:theme:v2";

/** デフォルトのライトマットテーマ */
export const DEFAULT_LIGHT_THEME: ThemeConfig = {
    id: "matte-light",
    name: "マットライト",
    mode: "solid",
    surfaceTone: "light",
    colors: ["#f1f5f9"],
    angleDeg: 135,
    accentColor: "#5865f2",
};

/** デフォルトのダークマットテーマ */
export const DEFAULT_DARK_THEME: ThemeConfig = {
    id: "matte-dark",
    name: "マットダーク",
    mode: "solid",
    surfaceTone: "dark",
    colors: ["#1b1c1f"],
    angleDeg: 135,
    accentColor: "#ffffff",
};

/** プリセットテーマ一覧（単色およびDiscord風2〜3色グラデーション） */
export const THEME_PRESETS: readonly ThemeConfig[] = [
    DEFAULT_LIGHT_THEME,
    DEFAULT_DARK_THEME,
    {
        id: "discord-blurple",
        name: "ブラープルナイト",
        mode: "gradient",
        surfaceTone: "dark",
        colors: ["#2b2d42", "#3b3e79", "#5865f2"],
        angleDeg: 135,
        accentColor: "#7289da",
    },
    {
        id: "mint-breeze",
        name: "ミントブリーズ",
        mode: "gradient",
        surfaceTone: "light",
        colors: ["#e0f2fe", "#d1fae5"],
        angleDeg: 120,
        accentColor: "#0d9488",
    },
    {
        id: "sunset-dusk",
        name: "サンセットダスク",
        mode: "gradient",
        surfaceTone: "dark",
        colors: ["#31102f", "#6b2150", "#b45309"],
        angleDeg: 145,
        accentColor: "#f59e0b",
    },
    {
        id: "crimson-slate",
        name: "クリムゾンスレート",
        mode: "gradient",
        surfaceTone: "dark",
        colors: ["#18181b", "#3f1d2b", "#7f1d1d"],
        angleDeg: 160,
        accentColor: "#f43f5e",
    },
    {
        id: "sakura-paper",
        name: "サクラペーパー",
        mode: "gradient",
        surfaceTone: "light",
        colors: ["#fdf2f8", "#fce7f3", "#ede9fe"],
        angleDeg: 130,
        accentColor: "#db2777",
    },
];
