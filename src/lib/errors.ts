/**
 * URLバイナリデータのエンコードまたはデコード時の異常を表す例外。
 */
export class CodecError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "CodecError";
    }
}

/**
 * 複数カレンダーの統合時に解決不能な予定競合が発生した際の例外。
 */
export class MergeConflictError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "MergeConflictError";
    }
}

/**
 * Discord認証およびSupabaseユーザー同期で発生した異常を表す例外。
 */
export class AuthError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "AuthError";
    }
}
