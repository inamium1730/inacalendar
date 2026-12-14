/** 横幅5倍ズーム時のセル内時間グリッドのProps */
export interface TimeSnapRulerProps {
    zoomProgress: number;
}

const HOUR_LABELS = [0, 6, 12, 18, 24] as const;

/**
 * 横幅5倍ズーム中にセルのレイアウトを崩さず重畳表示する縦幅フルの24時間グリッド。
 */
export const TimeSnapRuler = ({ zoomProgress }: TimeSnapRulerProps) => {
    return (
        <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[4] overflow-hidden"
            style={{ opacity: zoomProgress }}
        >
            <svg
                aria-hidden="true"
                viewBox="0 0 96 100"
                preserveAspectRatio="none"
                className="h-full w-full text-[var(--text-secondary)]"
            >
                {Array.from({ length: 23 }, (_, idx) => {
                    const hour = idx + 1;
                    const x = hour * 4;
                    const isMajor = hour % 6 === 0;
                    return (
                        <line
                            key={`hour-${hour}`}
                            x1={x}
                            y1={0}
                            x2={x}
                            y2={100}
                            stroke="currentColor"
                            strokeOpacity={isMajor ? 0.38 : 0.18}
                            strokeWidth={isMajor ? 0.6 : 0.35}
                            vectorEffect="non-scaling-stroke"
                        />
                    );
                })}
            </svg>

            <div className="pointer-events-none absolute inset-x-0.5 bottom-0.5 flex justify-between text-[10px] font-semibold leading-none tabular-nums text-[var(--text-secondary)]">
                {HOUR_LABELS.map((hour) => (
                    <span key={hour}>{hour}</span>
                ))}
            </div>
        </div>
    );
};
