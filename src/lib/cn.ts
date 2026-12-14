/**
 * 条件付きクラス名を結合し、空や偽値を取り除いた文字列を返す。
 */
export const cn = (...classes: Array<string | false | null | undefined>): string => {
    return classes.filter((item): item is string => Boolean(item)).join(" ");
};
