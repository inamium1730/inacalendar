import { describe, expect, it } from "vitest";
import { getJapaneseHolidayByMs, getJapaneseHolidayName } from "./japanese-holidays.ts";

describe("japanese-holidays", () => {
    it("2026年の固定祝日・ハッピーマンデー・春分秋分を判定できる", () => {
        expect(getJapaneseHolidayName(2026, 1, 1)).toBe("元日");
        expect(getJapaneseHolidayName(2026, 1, 12)).toBe("成人の日");
        expect(getJapaneseHolidayName(2026, 3, 20)).toBe("春分の日");
        expect(getJapaneseHolidayName(2026, 9, 21)).toBe("敬老の日");
        expect(getJapaneseHolidayName(2026, 9, 23)).toBe("秋分の日");
        expect(getJapaneseHolidayName(2026, 12, 14)).toBeNull();
    });

    it("振替休日（GW連続祝日繰り越し）と国民の休日（2026年9月22日）を判定できる", () => {
        expect(getJapaneseHolidayName(2026, 5, 3)).toBe("憲法記念日");
        expect(getJapaneseHolidayName(2026, 5, 4)).toBe("みどりの日");
        expect(getJapaneseHolidayName(2026, 5, 5)).toBe("こどもの日");
        expect(getJapaneseHolidayName(2026, 5, 6)).toBe("振替休日");
        expect(getJapaneseHolidayName(2026, 9, 22)).toBe("国民の休日");
        expect(getJapaneseHolidayName(2027, 3, 22)).toBe("振替休日");
    });

    it("ミリ秒タイムスタンプから祝日名を判定できる", () => {
        const holidayMs = new Date(2026, 10, 23, 0, 0, 0, 0).getTime();
        const weekdayMs = new Date(2026, 10, 24, 0, 0, 0, 0).getTime();
        expect(getJapaneseHolidayByMs(holidayMs)).toBe("勤労感謝の日");
        expect(getJapaneseHolidayByMs(weekdayMs)).toBeNull();
    });
});
