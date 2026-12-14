import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "../lib/cn.ts";
import type { ToastMessage } from "../types/calendar.ts";

/** 下部白色トーストのProps */
export interface BottomToastListProps {
    toasts: readonly ToastMessage[];
    onDismiss: (id: string) => void;
}

interface SwipeableToastItemProps {
    toast: ToastMessage;
    onDismiss: (id: string) => void;
}

const SwipeableToastItem = ({ toast, onDismiss }: SwipeableToastItemProps) => {
    const [offsetX, setOffsetX] = useState<number>(0);
    const [isSwiping, setIsSwiping] = useState<boolean>(false);
    const startXRef = useRef<number | null>(null);

    const handlePointerDown = (event: React.PointerEvent<HTMLOutputElement>): void => {
        startXRef.current = event.clientX;
        setIsSwiping(true);
    };

    const handlePointerMove = (event: React.PointerEvent<HTMLOutputElement>): void => {
        if (startXRef.current === null) {
            return;
        }
        setOffsetX(event.clientX - startXRef.current);
    };

    const handlePointerEnd = (): void => {
        if (startXRef.current === null) {
            return;
        }
        startXRef.current = null;
        setIsSwiping(false);
        if (Math.abs(offsetX) >= 48) {
            onDismiss(toast.id);
        } else {
            setOffsetX(0);
        }
    };

    const swipeOpacity = Math.max(0.15, 1 - Math.abs(offsetX) / 140);

    return (
        <output
            data-bottom-toast="true"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            style={{
                transform: `translateX(${offsetX}px)`,
                opacity: swipeOpacity,
            }}
            className={cn(
                "pointer-events-auto flex w-full max-w-sm touch-pan-y select-none items-center gap-2.5 rounded-2xl bg-white px-4 py-3 text-xs font-semibold text-neutral-900",
                isSwiping ? "" : "transition-all duration-200 ease-out",
            )}
        >
            {toast.kind === "error" ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
            ) : toast.kind === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
                <Info className="h-4 w-4 shrink-0 text-neutral-700" />
            )}
            <span className="flex-1 leading-snug">{toast.text}</span>
        </output>
    );
};

/**
 * 画面下部に表示される白色トースト通知。左右スワイプで即座に消去できる。
 */
export const BottomToastList = ({ toasts, onDismiss }: BottomToastListProps) => {
    if (toasts.length === 0) {
        return null;
    }

    return (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex flex-col items-center gap-2 px-4">
            {toasts.map((toast) => (
                <SwipeableToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
            ))}
        </div>
    );
};
