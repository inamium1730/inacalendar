import type { MarkupInterval } from "../types/calendar.ts";
import type { NotificationReminder } from "../types/user.ts";
import { formatDateTimeRange } from "./time-utils.ts";

const REMINDER_STORAGE_KEY = "inacalendar:reminder:v1";

/**
 * 保存済みのブラウザ通知リマインダー設定を読み込む。
 */
export const loadReminderConfig = (): NotificationReminder => {
    try {
        const raw = window.localStorage.getItem(REMINDER_STORAGE_KEY);
        if (!raw) {
            return { isEnabled: false, leadMinutes: 15 };
        }
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== "object" || parsed === null) {
            return { isEnabled: false, leadMinutes: 15 };
        }
        const lead: unknown = Reflect.get(parsed, "leadMinutes");
        const isEnabled: unknown = Reflect.get(parsed, "isEnabled");
        const validLead = lead === 0 || lead === 15 || lead === 30 || lead === 60 ? lead : 15;
        return {
            isEnabled: Boolean(isEnabled),
            leadMinutes: validLead,
        };
    } catch {
        return { isEnabled: false, leadMinutes: 15 };
    }
};

/**
 * ブラウザ通知リマインダー設定を localStorage へ保存する。
 */
export const saveReminderConfig = (config: NotificationReminder): void => {
    try {
        window.localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(config));
    } catch {
        // ストレージ書き込み不可時は無視する
    }
};

/**
 * ブラウザの Notification API 権限を要求し、許可された場合のみ true を返す。
 */
export const requestBrowserNotificationPermission = async (): Promise<boolean> => {
    if (typeof Notification === "undefined") {
        return false;
    }
    if (Notification.permission === "granted") {
        return true;
    }
    if (Notification.permission === "denied") {
        return false;
    }
    const result = await Notification.requestPermission();
    return result === "granted";
};

/**
 * 確定マークアップに対するブラウザ通知タイマーを登録し、全解除用のクリーンアップ関数を返す。
 */
export const scheduleMarkupNotifications = (
    calendarTitle: string,
    markups: readonly MarkupInterval[],
    config: NotificationReminder,
): (() => void) => {
    if (
        !config.isEnabled ||
        typeof Notification === "undefined" ||
        Notification.permission !== "granted"
    ) {
        return () => {};
    }

    const nowMs = Date.now();
    const leadMs = config.leadMinutes * 60 * 1000;
    const maxTimeoutMs = 2_147_483_647;
    const timerIds: number[] = [];

    for (const markup of markups) {
        const notifyAtMs = markup.startMs - leadMs;
        const delayMs = notifyAtMs - nowMs;
        if (delayMs < 0 || delayMs > maxTimeoutMs) {
            continue;
        }
        const timerId = window.setTimeout(() => {
            const leadLabel =
                config.leadMinutes === 0 ? "まもなく開始" : `${config.leadMinutes}分前`;
            new Notification(`${calendarTitle} (${leadLabel})`, {
                body: `確定予定: ${formatDateTimeRange(markup.startMs, markup.endMs)}`,
            });
        }, delayMs);
        timerIds.push(timerId);
    }

    return () => {
        for (const id of timerIds) {
            window.clearTimeout(id);
        }
    };
};
