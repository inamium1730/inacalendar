const yearlyHolidayCache = new Map<number, Map<string, string>>();

const formatDateKey = (month: number, day: number): string => {
    return `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

const getNthMondayDay = (year: number, month: number, nth: number): number => {
    const firstWeekday = new Date(year, month - 1, 1).getDay();
    const firstMondayOffset = (8 - firstWeekday) % 7;
    return 1 + firstMondayOffset + (nth - 1) * 7;
};

const getVernalEquinoxDay = (year: number): number => {
    return Math.floor(20.8431 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
};

const getAutumnalEquinoxDay = (year: number): number => {
    return Math.floor(23.2488 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
};

const buildYearHolidayMap = (year: number): Map<string, string> => {
    const baseHolidays = new Map<string, string>([
        ["01-01", "元日"],
        [formatDateKey(1, getNthMondayDay(year, 1, 2)), "成人の日"],
        ["02-11", "建国記念の日"],
        ["02-23", "天皇誕生日"],
        [formatDateKey(3, getVernalEquinoxDay(year)), "春分の日"],
        ["04-29", "昭和の日"],
        ["05-03", "憲法記念日"],
        ["05-04", "みどりの日"],
        ["05-05", "こどもの日"],
        [formatDateKey(7, getNthMondayDay(year, 7, 3)), "海の日"],
        ["08-11", "山の日"],
        [formatDateKey(9, getNthMondayDay(year, 9, 3)), "敬老の日"],
        [formatDateKey(9, getAutumnalEquinoxDay(year)), "秋分の日"],
        [formatDateKey(10, getNthMondayDay(year, 10, 2)), "スポーツの日"],
        ["11-03", "文化の日"],
        ["11-23", "勤労感謝の日"],
    ]);

    const result = new Map<string, string>(baseHolidays);

    // 国民の休日（前日と翌日が国民の祝日である平日）を追加する
    for (let month = 1; month <= 12; month += 1) {
        const daysInMonth = new Date(year, month, 0).getDate();
        for (let day = 1; day <= daysInMonth; day += 1) {
            const key = formatDateKey(month, day);
            if (result.has(key)) {
                continue;
            }
            const current = new Date(year, month - 1, day);
            if (current.getDay() === 0) {
                continue;
            }
            const prev = new Date(year, month - 1, day - 1);
            const next = new Date(year, month - 1, day + 1);
            const prevKey = formatDateKey(prev.getMonth() + 1, prev.getDate());
            const nextKey = formatDateKey(next.getMonth() + 1, next.getDate());
            if (
                prev.getFullYear() === year &&
                next.getFullYear() === year &&
                baseHolidays.has(prevKey) &&
                baseHolidays.has(nextKey)
            ) {
                result.set(key, "国民の休日");
            }
        }
    }

    // 振替休日（日曜日の祝日の翌日以降の最も近い非祝日平日）を追加する
    for (const [key] of baseHolidays.entries()) {
        const [monthStr, dayStr] = key.split("-");
        const month = Number(monthStr);
        const day = Number(dayStr);
        const date = new Date(year, month - 1, day);
        if (date.getDay() !== 0) {
            continue;
        }
        const cursor = new Date(year, month - 1, day + 1);
        while (cursor.getFullYear() === year) {
            const cursorKey = formatDateKey(cursor.getMonth() + 1, cursor.getDate());
            if (!result.has(cursorKey)) {
                result.set(cursorKey, "振替休日");
                break;
            }
            cursor.setDate(cursor.getDate() + 1);
        }
    }

    return result;
};

/**
 * 指定した年・月（1〜12）・日が日本の祝日・振替休日・国民の休日に該当する場合に祝日名を返す。
 */
export const getJapaneseHolidayName = (year: number, month: number, day: number): string | null => {
    if (year < 1980 || year > 2099) {
        return null;
    }
    let yearMap = yearlyHolidayCache.get(year);
    if (!yearMap) {
        yearMap = buildYearHolidayMap(year);
        yearlyHolidayCache.set(year, yearMap);
    }
    return yearMap.get(formatDateKey(month, day)) ?? null;
};

/**
 * ローカル日付開始エポック（ミリ秒）に対応する日本の祝日名を返す。
 */
export const getJapaneseHolidayByMs = (dayStartMs: number): string | null => {
    const date = new Date(dayStartMs);
    return getJapaneseHolidayName(date.getFullYear(), date.getMonth() + 1, date.getDate());
};
