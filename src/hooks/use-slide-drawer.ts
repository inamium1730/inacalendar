import { type RefObject, useEffect, useState } from "react";

/** 右スライドインドロワーの開閉状態とアニメーション制御結果 */
export interface UseSlideDrawerResult {
    isRendered: boolean;
    isVisible: boolean;
}

/**
 * マウント時の開始位置を確定させたうえで、開閉両方向のスライド遷移を確実に発火させるフック。
 */
export const useSlideDrawer = (
    isOpen: boolean,
    panelRef: RefObject<HTMLElement | null>,
    durationMs = 170,
): UseSlideDrawerResult => {
    const [isRendered, setIsRendered] = useState<boolean>(isOpen);
    const [isVisible, setIsVisible] = useState<boolean>(false);

    useEffect(() => {
        if (isOpen) {
            setIsRendered(true);
            return;
        }
        setIsVisible(false);
        const timerId = window.setTimeout(() => {
            setIsRendered(false);
        }, durationMs);
        return () => {
            window.clearTimeout(timerId);
        };
    }, [durationMs, isOpen]);

    useEffect(() => {
        if (!isOpen || !isRendered) {
            return;
        }
        // 開始フレームの transform / opacity を確定させてから遷移先へ切り替える
        panelRef.current?.getBoundingClientRect();
        const rafId = window.requestAnimationFrame(() => {
            setIsVisible(true);
        });
        return () => {
            window.cancelAnimationFrame(rafId);
        };
    }, [isOpen, isRendered, panelRef]);

    return { isRendered, isVisible };
};
