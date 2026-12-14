import { type SupabaseClient, createClient } from "@supabase/supabase-js";
import type { UserProfile } from "../types/user.ts";
import { AuthError } from "./errors.ts";

const OAUTH_PENDING_DATA_KEY = "inacalendar:pending-data";

interface SupabaseUserRow {
    discord_id: string;
    display_name: string;
    avatar_url: string | null;
    updated_at: string;
}

let cachedClient: SupabaseClient | null = null;

const getEnvString = (value: unknown): string => {
    return typeof value === "string" ? value.trim() : "";
};

const getSupabaseCredentials = (): { url: string; anonKey: string } => {
    const url = getEnvString(import.meta.env.VITE_SUPABASE_URL);
    const anonKey = getEnvString(import.meta.env.VITE_SUPABASE_ANON_KEY);
    return { url, anonKey };
};

/**
 * Supabaseの接続設定が環境変数に存在するか判定する。
 */
export const isSupabaseConfigured = (): boolean => {
    const { url, anonKey } = getSupabaseCredentials();
    return Boolean(url && anonKey && !url.includes("your-project-id"));
};

const getClient = (): SupabaseClient => {
    if (!isSupabaseConfigured()) {
        throw new AuthError(
            "Supabaseの環境変数（VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY）が未設定です。",
        );
    }
    if (!cachedClient) {
        const { url, anonKey } = getSupabaseCredentials();
        cachedClient = createClient(url, anonKey, {
            auth: {
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true,
            },
        });
    }
    return cachedClient;
};

const readStringProperty = (target: object, key: string): string | null => {
    const value: unknown = Reflect.get(target, key);
    return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
};

const isUserRow = (value: unknown): value is SupabaseUserRow => {
    if (typeof value !== "object" || value === null) {
        return false;
    }
    const discordId: unknown = Reflect.get(value, "discord_id");
    const displayName: unknown = Reflect.get(value, "display_name");
    const avatarUrl: unknown = Reflect.get(value, "avatar_url");
    const updatedAt: unknown = Reflect.get(value, "updated_at");
    return (
        typeof discordId === "string" &&
        typeof displayName === "string" &&
        (avatarUrl === null || typeof avatarUrl === "string") &&
        typeof updatedAt === "string"
    );
};

const mapRowToProfile = (row: SupabaseUserRow): UserProfile => {
    return {
        discordId: row.discord_id,
        displayName: row.display_name,
        avatarUrl: row.avatar_url,
        updatedAt: row.updated_at,
    };
};

/**
 * OAuthリダイレクト前に現在の `?data=` クエリを退避し、認証復帰後に復元できるよう保存する。
 */
export const savePendingCalendarDataForAuth = (dataParam: string | null): void => {
    try {
        if (dataParam) {
            window.sessionStorage.setItem(OAUTH_PENDING_DATA_KEY, dataParam);
        } else {
            window.sessionStorage.removeItem(OAUTH_PENDING_DATA_KEY);
        }
    } catch {
        // sessionStorageが無効な環境では退避をスキップする
    }
};

/**
 * OAuthリダイレクト前に退避した `?data=` パラメータを取り出して消去する。
 */
export const consumePendingCalendarDataAfterAuth = (): string | null => {
    try {
        const value = window.sessionStorage.getItem(OAUTH_PENDING_DATA_KEY);
        if (value) {
            window.sessionStorage.removeItem(OAUTH_PENDING_DATA_KEY);
            return value;
        }
    } catch {
        return null;
    }
    return null;
};

/**
 * Discord OAuth2によるサインインを開始する。
 * @throws {AuthError} Supabase未設定またはOAuth開始エラー時
 */
export const signInWithDiscord = async (): Promise<void> => {
    const client = getClient();
    const currentParams = new URLSearchParams(window.location.search);
    savePendingCalendarDataForAuth(currentParams.get("data"));

    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const { error } = await client.auth.signInWithOAuth({
        provider: "discord",
        options: { redirectTo },
    });
    if (error) {
        throw new AuthError(`Discordログインの開始に失敗しました: ${error.message}`);
    }
};

/**
 * 現在のSupabaseセッションからログアウトする。
 * @throws {AuthError} ログアウト処理に失敗した場合
 */
export const signOutFromDiscord = async (): Promise<void> => {
    if (!isSupabaseConfigured()) {
        return;
    }
    const client = getClient();
    const { error } = await client.auth.signOut();
    if (error) {
        throw new AuthError(`ログアウトに失敗しました: ${error.message}`);
    }
};

/**
 * ログイン中のDiscordユーザー情報を取得し、`users` テーブルへ同期する。
 * @throws {AuthError} セッション取得またはDB同期に失敗した場合
 */
export const syncCurrentUserProfile = async (): Promise<UserProfile | null> => {
    if (!isSupabaseConfigured()) {
        return null;
    }
    const client = getClient();
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) {
        throw new AuthError(`認証セッションの確認に失敗しました: ${sessionError.message}`);
    }

    const authUser = sessionData.session?.user;
    if (!authUser) {
        return null;
    }

    const metadataValue: unknown = authUser.user_metadata;
    if (typeof metadataValue !== "object" || metadataValue === null) {
        throw new AuthError("Discordのユーザーメタデータを読み取れませんでした。");
    }
    const rawDiscordId =
        readStringProperty(metadataValue, "provider_id") ??
        readStringProperty(metadataValue, "sub");
    if (!rawDiscordId || !/^\d{1,20}$/.test(rawDiscordId)) {
        throw new AuthError("Discord Snowflake IDを取得できませんでした。");
    }

    const displayName = (
        readStringProperty(metadataValue, "full_name") ??
        readStringProperty(metadataValue, "name") ??
        readStringProperty(metadataValue, "user_name") ??
        `Discord-${rawDiscordId.slice(-4)}`
    ).slice(0, 64);

    const avatarUrl = readStringProperty(metadataValue, "avatar_url");
    const updatedAt = new Date().toISOString();

    const { error: upsertError } = await client.from("users").upsert(
        {
            discord_id: rawDiscordId,
            display_name: displayName,
            avatar_url: avatarUrl,
            updated_at: updatedAt,
        },
        { onConflict: "discord_id" },
    );
    if (upsertError) {
        throw new AuthError(`ユーザープロフィールの同期に失敗しました: ${upsertError.message}`);
    }

    return {
        discordId: rawDiscordId,
        displayName,
        avatarUrl,
        updatedAt,
    };
};

/**
 * カレンダーに含まれるDiscord ID一覧のユーザープロフィールを `users` テーブルから取得する。
 * @throws {AuthError} DBクエリに失敗した場合
 */
export const fetchUserProfilesByIds = async (
    discordIds: readonly string[],
): Promise<Record<string, UserProfile>> => {
    if (!isSupabaseConfigured() || discordIds.length === 0) {
        return {};
    }

    const client = getClient();
    const uniqueIds = Array.from(new Set(discordIds));
    const { data, error } = await client
        .from("users")
        .select("discord_id, display_name, avatar_url, updated_at")
        .in("discord_id", uniqueIds);

    if (error) {
        throw new AuthError(`メンバー情報の取得に失敗しました: ${error.message}`);
    }

    const profileMap: Record<string, UserProfile> = {};
    if (Array.isArray(data)) {
        for (const item of data) {
            if (isUserRow(item)) {
                const profile = mapRowToProfile(item);
                profileMap[profile.discordId] = profile;
            }
        }
    }
    return profileMap;
};

/**
 * 認証状態変化の購読を開始し、解除関数を返す。
 */
export const subscribeAuthChanges = (onChange: () => void): (() => void) => {
    if (!isSupabaseConfigured()) {
        return () => {};
    }
    const client = getClient();
    const { data } = client.auth.onAuthStateChange(() => {
        onChange();
    });
    return () => {
        data.subscription.unsubscribe();
    };
};
