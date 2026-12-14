/** バイナリシリアライズおよびカレンダープロトコル共有定数 */
export const PROTOCOL_VERSION = 0x02;

/** タイトル未設定時のデフォルトカレンダー名 */
export const DEFAULT_CALENDAR_TITLE = "無題のカレンダー";

/** 2026-01-01 00:00 JST に対応するUTCエポック（ミリ秒） */
export const EPOCH_BASE_MS = Date.UTC(2025, 11, 31, 15, 0, 0, 0);

/** 15分単位のミリ秒数 */
export const QUARTER_HOUR_MS = 15 * 60 * 1000;

/** 1日あたりのミリ秒数 */
export const DAY_MS = 24 * 60 * 60 * 1000;

/** タイトルのUTF-8最大バイト長 */
export const MAX_TITLE_BYTES = 255;

/** 登録可能な最大メンバー数 */
export const MAX_MEMBERS = 255;

/** 1メンバーあたりの最大区間数 */
export const MAX_INTERVALS_PER_MEMBER = 255;

/** 確定マークアップの最大区間数 */
export const MAX_MARKUPS = 255;

/** 16ビット符号なし整数の最大値 */
export const MAX_UINT16 = 0xffff;

/** 1区間の長さ（15分単位）の上限値（下位15bit） */
export const MAX_DURATION_UNITS = 0x7fff;

/** 種別フラグのビットマスク（MSB = 1 が unavailable） */
export const UNAVAILABLE_FLAG_MASK = 0x8000;

/** 区間長を取り出すビットマスク */
export const DURATION_MASK = 0x7fff;

/** Discord等の共有に適した推奨URL文字数上限 */
export const RECOMMENDED_MAX_URL_LENGTH = 2000;

/** カレンダーデータを保持するURLクエリパラメータ名 */
export const DATA_QUERY_KEY = "data";
