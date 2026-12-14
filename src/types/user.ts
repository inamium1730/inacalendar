/** DiscordおよびSupabaseで管理するユーザープロフィール */
export interface UserProfile {
    discordId: string;
    displayName: string;
    avatarUrl: string | null;
    updatedAt: string;
}

/** 背景カラーモード */
export type ThemeMode = "solid" | "gradient";

/** マットパネルの明暗トーン */
export type SurfaceTone = "light" | "dark";

/** ユーザーがカスタマイズ可能なテーマ設定 */
export interface ThemeConfig {
    id: string;
    name: string;
    mode: ThemeMode;
    surfaceTone: SurfaceTone;
    colors: string[];
    angleDeg: number;
    accentColor: string;
}

/** ブラウザ通知のリマインダー設定 */
export interface NotificationReminder {
    isEnabled: boolean;
    leadMinutes: 0 | 15 | 30 | 60;
}
