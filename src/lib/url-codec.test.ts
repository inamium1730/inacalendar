import { describe, expect, it } from "vitest";
import {
    DAY_MS,
    DEFAULT_CALENDAR_TITLE,
    EPOCH_BASE_MS,
    MAX_MEMBERS,
    QUARTER_HOUR_MS,
} from "../constants/protocol.ts";
import type { CalendarData } from "../types/calendar.ts";
import { CodecError } from "./errors.ts";
import {
    decodeCalendarData,
    deserializeCalendarBinary,
    encodeCalendarData,
    extractDataParamFromInput,
    serializeCalendarBinary,
} from "./url-codec.ts";

describe("url-codec", () => {
    it("空のカレンダーをデフォルトタイトルで往復エンコード・デコードできる", async () => {
        const input: CalendarData = {
            title: DEFAULT_CALENDAR_TITLE,
            members: [],
            markups: [],
        };
        const fixedNow = EPOCH_BASE_MS + 10 * DAY_MS;
        const encoded = await encodeCalendarData(input, fixedNow);
        const decoded = await decodeCalendarData(encoded);

        expect(decoded).toEqual(input);
        expect(encoded).not.toMatch(/[+/=]/);
    });

    it("深夜跨ぎ・複数メンバー・確定マークアップを含むデータを正確に往復変換できる", async () => {
        const day0 = EPOCH_BASE_MS + 347 * DAY_MS;
        const input: CalendarData = {
            title: "年末APEXフルパ調整",
            members: [
                {
                    discordId: "123456789012345678",
                    intervals: [
                        {
                            type: "available",
                            startMs: day0 + 21 * 4 * QUARTER_HOUR_MS,
                            endMs: day0 + 26 * 4 * QUARTER_HOUR_MS,
                        },
                        {
                            type: "unavailable",
                            startMs: day0 + DAY_MS + 10 * 4 * QUARTER_HOUR_MS,
                            endMs: day0 + DAY_MS + 12 * 4 * QUARTER_HOUR_MS + QUARTER_HOUR_MS,
                        },
                    ],
                },
                {
                    discordId: "987654321098765432",
                    intervals: [
                        {
                            type: "available",
                            startMs: day0 + 22 * 4 * QUARTER_HOUR_MS,
                            endMs: day0 + 25 * 4 * QUARTER_HOUR_MS,
                        },
                    ],
                },
            ],
            markups: [
                {
                    startMs: day0 + 22 * 4 * QUARTER_HOUR_MS,
                    endMs: day0 + 24 * 4 * QUARTER_HOUR_MS,
                },
            ],
        };

        const encoded = await encodeCalendarData(input);
        const decoded = await decodeCalendarData(encoded);
        expect(decoded).toEqual(input);
    });

    it("未来の遠い日付（2032年）でも動的BaseDate再基準化によりUint16溢れを起こさず変換できる", async () => {
        const year2032Ms = EPOCH_BASE_MS + 2500 * DAY_MS;
        const input: CalendarData = {
            title: "長期プロジェクト定例",
            members: [
                {
                    discordId: "111222333444555666",
                    intervals: [
                        {
                            type: "available",
                            startMs: year2032Ms + 8 * QUARTER_HOUR_MS,
                            endMs: year2032Ms + 16 * QUARTER_HOUR_MS,
                        },
                    ],
                },
            ],
            markups: [],
        };

        const binary = serializeCalendarBinary(input);
        const view = new DataView(binary.buffer);
        expect(view.getUint8(0)).toBe(0x02);
        expect(view.getUint16(1, false)).toBe(2500);

        const encoded = await encodeCalendarData(input);
        const decoded = await decodeCalendarData(encoded);
        expect(decoded).toEqual(input);
    });

    it("15分単位境界にない時刻はエンコード時に15分単位へ丸められる", () => {
        const dayMs = EPOCH_BASE_MS + 5 * DAY_MS;
        const input: CalendarData = {
            title: "丸め検証",
            members: [
                {
                    discordId: "100000000000000001",
                    intervals: [
                        {
                            type: "available",
                            startMs: dayMs + 7 * 60 * 1000,
                            endMs: dayMs + 23 * 60 * 1000,
                        },
                    ],
                },
            ],
            markups: [],
        };

        const decoded = deserializeCalendarBinary(serializeCalendarBinary(input));
        expect(decoded.members[0]?.intervals[0]).toEqual({
            type: "available",
            startMs: dayMs,
            endMs: dayMs + 30 * 60 * 1000,
        });
    });

    it("タイトルUTF-8長とメンバー数の境界値（255まで許可・256でCodecError）を検証する", () => {
        const maxTitle = "a".repeat(255);
        const okCalendar: CalendarData = {
            title: maxTitle,
            members: Array.from({ length: MAX_MEMBERS }, (_, index) => ({
                discordId: String(100000000000000000n + BigInt(index)),
                intervals: [],
            })),
            markups: [],
        };

        const binary = serializeCalendarBinary(okCalendar, EPOCH_BASE_MS);
        const restored = deserializeCalendarBinary(binary);
        expect(restored.title).toBe(maxTitle);
        expect(restored.members).toHaveLength(MAX_MEMBERS);

        const tooLongTitleCalendar: CalendarData = {
            title: "あ".repeat(86),
            members: [],
            markups: [],
        };
        expect(() => serializeCalendarBinary(tooLongTitleCalendar, EPOCH_BASE_MS)).toThrow(
            CodecError,
        );
    });

    it("破損データ・不正バージョン・不正Base64に対してCodecErrorを投げる", async () => {
        await expect(decodeCalendarData("not!valid!base64")).rejects.toThrow(CodecError);
        await expect(decodeCalendarData("AAAA")).rejects.toThrow(CodecError);

        const validBytes = serializeCalendarBinary(
            { title: "テスト", members: [], markups: [] },
            EPOCH_BASE_MS,
        );
        const badVersion = new Uint8Array(validBytes);
        badVersion[0] = 0x99;
        expect(() => deserializeCalendarBinary(badVersion)).toThrow(CodecError);

        const truncated = validBytes.subarray(0, validBytes.length - 1);
        expect(() => deserializeCalendarBinary(truncated)).toThrow(CodecError);

        const trailing = new Uint8Array(validBytes.length + 1);
        trailing.set(validBytes);
        trailing[trailing.length - 1] = 0xff;
        expect(() => deserializeCalendarBinary(trailing)).toThrow(CodecError);
    });

    it("Discordマークダウン記法・URL文字列全体・data値のみからdataパラメータを抽出できる", () => {
        expect(
            extractDataParamFromInput(
                "[無題のカレンダー](<https://example.com/inacalendar/?data=abc_123-xyz>)",
            ),
        ).toBe("abc_123-xyz");
        expect(
            extractDataParamFromInput("[タイトル](https://example.com/inacalendar/?data=xyz_789)"),
        ).toBe("xyz_789");
        expect(extractDataParamFromInput("https://example.com/inacalendar/?data=abc_123-xyz")).toBe(
            "abc_123-xyz",
        );
        expect(extractDataParamFromInput("?data=abc_123")).toBe("abc_123");
        expect(extractDataParamFromInput("abc_123")).toBe("abc_123");
        expect(() => extractDataParamFromInput("https://example.com/")).toThrow(CodecError);
    });
});
