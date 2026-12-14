import {
    DATA_QUERY_KEY,
    DAY_MS,
    DEFAULT_CALENDAR_TITLE,
    DURATION_MASK,
    EPOCH_BASE_MS,
    MAX_DURATION_UNITS,
    MAX_INTERVALS_PER_MEMBER,
    MAX_MARKUPS,
    MAX_MEMBERS,
    MAX_TITLE_BYTES,
    MAX_UINT16,
    PROTOCOL_VERSION,
    QUARTER_HOUR_MS,
    UNAVAILABLE_FLAG_MASK,
} from "../constants/protocol.ts";
import type {
    CalendarData,
    IntervalKind,
    MarkupInterval,
    MemberSchedule,
    TimeInterval,
} from "../types/calendar.ts";
import { CodecError } from "./errors.ts";
import { getLocalDayStartMs, snapToQuarterHour } from "./time-utils.ts";

const bytesToBase64Url = (bytes: Uint8Array): string => {
    let binary = "";
    const chunkSize = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        const chunk = bytes.subarray(offset, offset + chunkSize);
        binary += String.fromCharCode(...chunk);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
};

const base64UrlToBytes = (encoded: string): Uint8Array => {
    if (!encoded || !/^[A-Za-z0-9_-]+$/.test(encoded)) {
        throw new CodecError("URLパラメータのBase64形式が不正です。");
    }
    const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const paddingLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + "=".repeat(paddingLength);

    try {
        const binary = atob(padded);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) {
            bytes[index] = binary.charCodeAt(index);
        }
        return bytes;
    } catch {
        throw new CodecError("Base64デコードに失敗しました。");
    }
};

const compressDeflateRaw = async (input: Uint8Array): Promise<Uint8Array> => {
    if (typeof CompressionStream === "undefined") {
        throw new CodecError("このブラウザは CompressionStream(deflate-raw) に対応していません。");
    }
    const stream = new CompressionStream("deflate-raw");
    const writer = stream.writable.getWriter();
    const bufferCopy = new Uint8Array(input.byteLength);
    bufferCopy.set(input);
    await writer.write(bufferCopy);
    await writer.close();

    const compressed = await new Response(stream.readable).arrayBuffer();
    return new Uint8Array(compressed);
};

const decompressDeflateRaw = async (input: Uint8Array): Promise<Uint8Array> => {
    if (typeof DecompressionStream === "undefined") {
        throw new CodecError(
            "このブラウザは DecompressionStream(deflate-raw) に対応していません。",
        );
    }
    try {
        const stream = new DecompressionStream("deflate-raw");
        const writer = stream.writable.getWriter();
        const bufferCopy = new Uint8Array(input.byteLength);
        bufferCopy.set(input);
        await writer.write(bufferCopy);
        await writer.close();

        const decompressed = await new Response(stream.readable).arrayBuffer();
        return new Uint8Array(decompressed);
    } catch {
        throw new CodecError(
            "圧縮データの展開に失敗しました。URLが途中で切れている可能性があります。",
        );
    }
};

const parseDiscordId = (discordId: string): bigint => {
    if (!/^\d{1,20}$/.test(discordId)) {
        throw new CodecError(`不正なDiscord IDです: ${discordId}`);
    }
    const parsed = BigInt(discordId);
    if (parsed < 0n || parsed > 0xffffffffffffffffn) {
        throw new CodecError(`Discord IDが64bit符号なし整数の範囲外です: ${discordId}`);
    }
    return parsed;
};

const computeDynamicBaseDays = (
    members: readonly MemberSchedule[],
    markups: readonly MarkupInterval[],
    nowMs: number,
): number => {
    let minStartMs = Number.POSITIVE_INFINITY;
    for (const member of members) {
        for (const interval of member.intervals) {
            const start = snapToQuarterHour(interval.startMs);
            if (start < minStartMs) {
                minStartMs = start;
            }
        }
    }
    for (const markup of markups) {
        const start = snapToQuarterHour(markup.startMs);
        if (start < minStartMs) {
            minStartMs = start;
        }
    }

    const referenceMs = Number.isFinite(minStartMs) ? minStartMs : getLocalDayStartMs(nowMs);
    const baseDays = Math.floor((referenceMs - EPOCH_BASE_MS) / DAY_MS);
    if (baseDays < 0 || baseDays > MAX_UINT16) {
        throw new CodecError("基準日がプロトコルで表現可能な範囲（2026年〜約179年後）外です。");
    }
    return baseDays;
};

/**
 * カレンダーデータを動的BaseDate基準のバイナリ配列へシリアライズする。
 * @throws {CodecError} タイトル長・件数上限・日時範囲が仕様を超える場合
 */
export const serializeCalendarBinary = (
    calendar: CalendarData,
    nowMs: number = Date.now(),
): Uint8Array => {
    const title = calendar.title.trim() || DEFAULT_CALENDAR_TITLE;
    const encoder = new TextEncoder();
    const titleBytes = encoder.encode(title);
    if (titleBytes.length > MAX_TITLE_BYTES) {
        throw new CodecError(`カレンダー名はUTF-8で${MAX_TITLE_BYTES}バイト以内にしてください。`);
    }

    if (calendar.members.length > MAX_MEMBERS) {
        throw new CodecError(`登録メンバー数は最大${MAX_MEMBERS}人までです。`);
    }
    if (calendar.markups.length > MAX_MARKUPS) {
        throw new CodecError(`確定マークアップ数は最大${MAX_MARKUPS}件までです。`);
    }

    const baseDays = computeDynamicBaseDays(calendar.members, calendar.markups, nowMs);
    const baseEpochMs = EPOCH_BASE_MS + baseDays * DAY_MS;

    let totalBytes = 3 + 1 + titleBytes.length + 1 + 1 + calendar.markups.length * 4;
    for (const member of calendar.members) {
        if (member.intervals.length > MAX_INTERVALS_PER_MEMBER) {
            throw new CodecError(
                `1メンバーあたりの予定区間数は最大${MAX_INTERVALS_PER_MEMBER}件までです。`,
            );
        }
        totalBytes += 8 + 1 + member.intervals.length * 4;
    }

    const buffer = new Uint8Array(totalBytes);
    const view = new DataView(buffer.buffer);
    let offset = 0;

    view.setUint8(offset, PROTOCOL_VERSION);
    offset += 1;
    view.setUint16(offset, baseDays, false);
    offset += 2;

    view.setUint8(offset, titleBytes.length);
    offset += 1;
    buffer.set(titleBytes, offset);
    offset += titleBytes.length;

    view.setUint8(offset, calendar.members.length);
    offset += 1;

    for (const member of calendar.members) {
        const discordBigInt = parseDiscordId(member.discordId);
        view.setBigUint64(offset, discordBigInt, false);
        offset += 8;

        view.setUint8(offset, member.intervals.length);
        offset += 1;

        for (const interval of member.intervals) {
            const startMs = snapToQuarterHour(interval.startMs);
            const endMs = snapToQuarterHour(interval.endMs);
            const startUnits = Math.round((startMs - baseEpochMs) / QUARTER_HOUR_MS);
            const durationUnits = Math.round((endMs - startMs) / QUARTER_HOUR_MS);

            if (startUnits < 0 || startUnits > MAX_UINT16) {
                throw new CodecError("予定の開始時刻が動的基準日の表現上限を超えています。");
            }
            if (durationUnits <= 0 || durationUnits > MAX_DURATION_UNITS) {
                throw new CodecError("予定の区間長が15分単位の許容範囲外です。");
            }

            const flag = interval.type === "unavailable" ? UNAVAILABLE_FLAG_MASK : 0;
            const typeAndDuration = flag | (durationUnits & DURATION_MASK);

            view.setUint16(offset, startUnits, false);
            offset += 2;
            view.setUint16(offset, typeAndDuration, false);
            offset += 2;
        }
    }

    view.setUint8(offset, calendar.markups.length);
    offset += 1;

    for (const markup of calendar.markups) {
        const startMs = snapToQuarterHour(markup.startMs);
        const endMs = snapToQuarterHour(markup.endMs);
        const startUnits = Math.round((startMs - baseEpochMs) / QUARTER_HOUR_MS);
        const durationUnits = Math.round((endMs - startMs) / QUARTER_HOUR_MS);

        if (startUnits < 0 || startUnits > MAX_UINT16) {
            throw new CodecError("マークアップの開始時刻が動的基準日の表現上限を超えています。");
        }
        if (durationUnits <= 0 || durationUnits > MAX_UINT16) {
            throw new CodecError("マークアップの区間長が許容範囲外です。");
        }

        view.setUint16(offset, startUnits, false);
        offset += 2;
        view.setUint16(offset, durationUnits, false);
        offset += 2;
    }

    return buffer;
};

/**
 * バイナリ配列をカレンダーデータへ復元する。
 * @throws {CodecError} バージョン不一致やバイト不足・余剰などの破損を検知した場合
 */
export const deserializeCalendarBinary = (bytes: Uint8Array): CalendarData => {
    if (bytes.byteLength < 6) {
        throw new CodecError("カレンダーデータが短すぎるため読み取れません。");
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 0;

    const requireRemaining = (neededBytes: number): void => {
        if (offset + neededBytes > bytes.byteLength) {
            throw new CodecError("カレンダーデータの途中で終端に達しました。");
        }
    };

    const version = view.getUint8(offset);
    offset += 1;
    if (version !== PROTOCOL_VERSION) {
        throw new CodecError(`未対応のプロトコルバージョンです: 0x${version.toString(16)}`);
    }

    const baseDays = view.getUint16(offset, false);
    offset += 2;
    const baseEpochMs = EPOCH_BASE_MS + baseDays * DAY_MS;

    const titleLength = view.getUint8(offset);
    offset += 1;
    requireRemaining(titleLength);
    const titleBytes = bytes.subarray(offset, offset + titleLength);
    offset += titleLength;
    const title =
        new TextDecoder("utf-8", { fatal: true }).decode(titleBytes) || DEFAULT_CALENDAR_TITLE;

    requireRemaining(1);
    const memberCount = view.getUint8(offset);
    offset += 1;

    const members: MemberSchedule[] = [];
    for (let memberIndex = 0; memberIndex < memberCount; memberIndex += 1) {
        requireRemaining(9);
        const discordId = view.getBigUint64(offset, false).toString();
        offset += 8;

        const intervalCount = view.getUint8(offset);
        offset += 1;
        requireRemaining(intervalCount * 4);

        const intervals: TimeInterval[] = [];
        for (let intervalIndex = 0; intervalIndex < intervalCount; intervalIndex += 1) {
            const startUnits = view.getUint16(offset, false);
            offset += 2;
            const typeAndDuration = view.getUint16(offset, false);
            offset += 2;

            const isUnavailable = (typeAndDuration & UNAVAILABLE_FLAG_MASK) !== 0;
            const durationUnits = typeAndDuration & DURATION_MASK;
            if (durationUnits === 0) {
                throw new CodecError("区間長が0の不正なデータが含まれています。");
            }

            const startMs = baseEpochMs + startUnits * QUARTER_HOUR_MS;
            const endMs = startMs + durationUnits * QUARTER_HOUR_MS;
            const intervalType: IntervalKind = isUnavailable ? "unavailable" : "available";
            intervals.push({ type: intervalType, startMs, endMs });
        }
        members.push({ discordId, intervals });
    }

    requireRemaining(1);
    const markupCount = view.getUint8(offset);
    offset += 1;
    requireRemaining(markupCount * 4);

    const markups: MarkupInterval[] = [];
    for (let markupIndex = 0; markupIndex < markupCount; markupIndex += 1) {
        const startUnits = view.getUint16(offset, false);
        offset += 2;
        const durationUnits = view.getUint16(offset, false);
        offset += 2;

        if (durationUnits === 0) {
            throw new CodecError("長さ0の不正なマークアップデータが含まれています。");
        }

        const startMs = baseEpochMs + startUnits * QUARTER_HOUR_MS;
        const endMs = startMs + durationUnits * QUARTER_HOUR_MS;
        markups.push({ startMs, endMs });
    }

    if (offset !== bytes.byteLength) {
        throw new CodecError("カレンダーデータの末尾に不正な余剰バイトがあります。");
    }

    return { title, members, markups };
};

/**
 * カレンダー状態を圧縮し、URLの `data` パラメータ用文字列へエンコードする。
 * @throws {CodecError} シリアライズまたは圧縮に失敗した場合
 */
export const encodeCalendarData = async (
    calendar: CalendarData,
    nowMs: number = Date.now(),
): Promise<string> => {
    const rawBinary = serializeCalendarBinary(calendar, nowMs);
    const compressed = await compressDeflateRaw(rawBinary);
    return bytesToBase64Url(compressed);
};

/**
 * URLの `data` パラメータ文字列を展開し、カレンダー状態へデコードする。
 * @throws {CodecError} Base64・圧縮展開・バイナリ検証に失敗した場合
 */
export const decodeCalendarData = async (encodedData: string): Promise<CalendarData> => {
    const compressed = base64UrlToBytes(encodedData.trim());
    const rawBinary = await decompressDeflateRaw(compressed);
    try {
        return deserializeCalendarBinary(rawBinary);
    } catch (error) {
        if (error instanceof CodecError) {
            throw error;
        }
        throw new CodecError("カレンダーデータの復元に失敗しました。");
    }
};

/**
 * Discordリンク形式（`[タイトル](<URL>)`）や共有URL・直接の `data` 値からペイロード文字列を抽出する。
 * @throws {CodecError} 有効なデータ文字列が見つからない場合
 */
export const extractDataParamFromInput = (input: string): string => {
    const trimmed = input.trim();
    if (!trimmed) {
        throw new CodecError("URLまたはデータ文字列が空です。");
    }

    const discordLinkMatch = trimmed.match(/\[[^\]]*\]\(\s*<?([^>\s)]+)>?\s*\)/);
    const candidate = discordLinkMatch?.[1]?.trim() ?? trimmed;

    if (candidate.includes("://") || candidate.includes("?")) {
        try {
            const parsedUrl = candidate.includes("://")
                ? new URL(candidate)
                : new URL(candidate, "https://example.invalid");
            const dataValue = parsedUrl.searchParams.get(DATA_QUERY_KEY);
            if (!dataValue) {
                throw new CodecError(`URL内に ?${DATA_QUERY_KEY}= パラメータが見つかりません。`);
            }
            return dataValue;
        } catch (error) {
            if (error instanceof CodecError) {
                throw error;
            }
            throw new CodecError("URLの解析に失敗しました。");
        }
    }

    return candidate.startsWith(`${DATA_QUERY_KEY}=`)
        ? candidate.slice(DATA_QUERY_KEY.length + 1)
        : candidate;
};
