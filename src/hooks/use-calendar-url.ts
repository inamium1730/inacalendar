import { useCallback, useEffect, useRef, useState } from "react";
import { DATA_QUERY_KEY, DEFAULT_CALENDAR_TITLE } from "../constants/protocol.ts";
import { CodecError } from "../lib/errors.ts";
import { consumePendingCalendarDataAfterAuth } from "../lib/supabase-client.ts";
import { decodeCalendarData, encodeCalendarData } from "../lib/url-codec.ts";
import type { CalendarData } from "../types/calendar.ts";

const createEmptyCalendar = (): CalendarData => ({
    title: DEFAULT_CALENDAR_TITLE,
    members: [],
    markups: [],
});

const buildUrlWithData = (encoded: string): string => {
    const url = new URL(window.location.href);
    url.searchParams.set(DATA_QUERY_KEY, encoded);
    return `${url.pathname}${url.search}${url.hash}`;
};

/** カレンダーURL双方向同期フックの戻り値 */
export interface UseCalendarUrlResult {
    calendar: CalendarData;
    encodedData: string;
    isDecoding: boolean;
    hasUrlData: boolean;
    updateCalendar: (updater: (prev: CalendarData) => CalendarData) => void;
    replaceCalendar: (next: CalendarData) => void;
}

/**
 * メモリ上のカレンダー状態とURLクエリパラメータ `?data=` を双方向同期するカスタムフック。
 */
export const useCalendarUrl = (onError: (message: string) => void): UseCalendarUrlResult => {
    const [calendar, setCalendar] = useState<CalendarData>(createEmptyCalendar);
    const [encodedData, setEncodedData] = useState<string>("");
    const [isDecoding, setIsDecoding] = useState<boolean>(false);
    const [hasUrlData, setHasUrlData] = useState<boolean>(false);
    const encodeSeqRef = useRef<number>(0);
    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;

    const syncToUrl = useCallback((nextCalendar: CalendarData): void => {
        const seq = encodeSeqRef.current + 1;
        encodeSeqRef.current = seq;
        void encodeCalendarData(nextCalendar)
            .then((encoded) => {
                if (encodeSeqRef.current !== seq) {
                    return;
                }
                const nextRelativeUrl = buildUrlWithData(encoded);
                window.history.replaceState(null, "", nextRelativeUrl);
                setEncodedData(encoded);
                setHasUrlData(true);
            })
            .catch((error: unknown) => {
                if (encodeSeqRef.current !== seq) {
                    return;
                }
                const message =
                    error instanceof CodecError
                        ? error.message
                        : "URLへのエンコード中にエラーが発生しました。";
                onErrorRef.current(message);
            });
    }, []);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const queryData = params.get(DATA_QUERY_KEY);
        const pendingData = queryData ? null : consumePendingCalendarDataAfterAuth();
        const initialData = queryData ?? pendingData;

        if (!initialData) {
            return;
        }

        let isCancelled = false;
        setIsDecoding(true);
        void decodeCalendarData(initialData)
            .then((decoded) => {
                if (isCancelled) {
                    return;
                }
                setCalendar(decoded);
                setEncodedData(initialData);
                setHasUrlData(true);
                if (pendingData) {
                    window.history.replaceState(null, "", buildUrlWithData(initialData));
                }
            })
            .catch((error: unknown) => {
                if (isCancelled) {
                    return;
                }
                const message =
                    error instanceof CodecError
                        ? error.message
                        : "共有URLのデータ復元に失敗しました。";
                onErrorRef.current(message);
            })
            .finally(() => {
                if (!isCancelled) {
                    setIsDecoding(false);
                }
            });

        return () => {
            isCancelled = true;
        };
    }, []);

    const updateCalendar = useCallback(
        (updater: (prev: CalendarData) => CalendarData): void => {
            setCalendar((prev) => {
                const next = updater(prev);
                syncToUrl(next);
                return next;
            });
        },
        [syncToUrl],
    );

    const replaceCalendar = useCallback(
        (next: CalendarData): void => {
            setCalendar(next);
            syncToUrl(next);
        },
        [syncToUrl],
    );

    return {
        calendar,
        encodedData,
        isDecoding,
        hasUrlData,
        updateCalendar,
        replaceCalendar,
    };
};
