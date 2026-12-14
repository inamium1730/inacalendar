// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./app.tsx";
import { DAY_MS } from "./constants/protocol.ts";
import { ceilToQuarterHour, getLocalDayStartMs } from "./lib/time-utils.ts";
import { encodeCalendarData } from "./lib/url-codec.ts";

const createMemoryStorage = (): Storage => {
    const store = new Map<string, string>();
    return {
        get length() {
            return store.size;
        },
        clear: () => store.clear(),
        getItem: (key: string) => store.get(key) ?? null,
        key: (index: number) => Array.from(store.keys())[index] ?? null,
        removeItem: (key: string) => {
            store.delete(key);
        },
        setItem: (key: string, value: string) => {
            store.set(key, value);
        },
    };
};

describe("App カレンダー入力統合テスト", () => {
    beforeEach(() => {
        window.history.replaceState(null, "", "/");
        Object.defineProperty(window, "localStorage", {
            configurable: true,
            value: createMemoryStorage(),
        });
        Object.defineProperty(window, "matchMedia", {
            writable: true,
            value: vi.fn().mockImplementation((query: string) => ({
                matches: false,
                media: query,
                onchange: null,
                addListener: vi.fn(),
                removeListener: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                dispatchEvent: vi.fn(),
            })),
        });
        if (!Element.prototype.scrollIntoView) {
            Element.prototype.scrollIntoView = vi.fn();
        }
        if (!document.elementsFromPoint) {
            document.elementsFromPoint = vi.fn(() => []);
        }
    });

    afterEach(() => {
        cleanup();
    });

    it("ヘッダは3本線メニュー・タイトル・透明円形4芒星ボタン・完全角丸共有ボタンで構成され、カレンダーより手前に配置される", () => {
        const { container } = render(<App />);
        const header = container.querySelector("header");
        const main = container.querySelector("main");
        expect(header).not.toBeNull();
        expect(main).not.toBeNull();
        if (header instanceof HTMLElement && main instanceof HTMLElement) {
            expect(header.className).not.toContain("border-b");
            expect(header.className).toContain("z-40");
            expect(main.className).toContain("z-0");

            const menuBtn = screen.getByRole("button", { name: "メニューを開く" });
            const pickupBtn = screen.getByRole("button", { name: "集まれる日候補" });
            const shareBtn = screen.getByRole("button", { name: "共有" });
            expect(menuBtn.className).toContain("rounded-full");
            expect(menuBtn.className).toContain("bg-transparent");
            expect(pickupBtn.className).toContain("rounded-full");
            expect(pickupBtn.className).toContain("bg-transparent");
            expect(shareBtn.className).toContain("rounded-full");
            expect(header.querySelectorAll("button").length).toBe(4);
            expect(header.querySelectorAll("select").length).toBe(0);

            fireEvent.click(pickupBtn);
            expect(screen.getByText("全員が集まれる候補日はまだありません。")).toBeDefined();
            fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
        }
        expect(screen.getAllByText("元日").length).toBeGreaterThan(0);
    });

    it("左メニューからマージや設定（アカウント・ライト/ダーク反転選択）を操作でき、ヒートマップと通知は非表示になっている", async () => {
        render(<App />);

        fireEvent.click(screen.getByRole("button", { name: "メニューを開く" }));
        const navDrawer = screen.getByRole("complementary", { name: "メニュー" });
        expect(navDrawer).toBeDefined();
        expect(screen.getByText("マージ")).toBeDefined();
        expect(screen.queryByText("ヒートマップ")).toBeNull();
        expect(screen.queryByText("確定予定の通知")).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: /設定/ }));
        expect(screen.getByText("アカウント")).toBeDefined();
        expect(screen.getByText("テーマ")).toBeDefined();

        const lightBtn = screen.getByRole("button", { name: "ライト" });
        const darkBtn = screen.getByRole("button", { name: "ダーク" });
        expect(lightBtn.className).toContain("bg-[var(--text-primary)]");
        expect(lightBtn.className).toContain("text-[var(--day-cell-bg)]");
        fireEvent.click(darkBtn);
        expect(darkBtn.className).toContain("bg-[var(--text-primary)]");
        expect(darkBtn.className).toContain("text-[var(--day-cell-bg)]");

        const switcher = screen.getByLabelText("テストユーザー切替");
        expect(switcher).toBeInstanceOf(HTMLSelectElement);
        fireEvent.change(switcher, { target: { value: "900000000000000002" } });
        if (switcher instanceof HTMLSelectElement) {
            expect(switcher.value).toBe("900000000000000002");
        }

        fireEvent.click(screen.getByRole("button", { name: /ログアウト/ }));
        if (switcher instanceof HTMLSelectElement) {
            expect(switcher.value).toBe("");
        }

        fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
        await waitFor(() => {
            expect(screen.queryByRole("complementary", { name: "メニュー" })).toBeNull();
        });
    });

    it("マージ画面でDiscord形式リンクからタイトルチップ表示・×キャンセル・競合時の逐次確認ができる", async () => {
        const targetDay = getLocalDayStartMs(Date.now()) + 2 * DAY_MS;
        const incomingEncoded = await encodeCalendarData({
            title: "外部メンバー予定",
            members: [
                {
                    discordId: "900000000000000001",
                    intervals: [
                        {
                            type: "unavailable",
                            startMs: targetDay,
                            endMs: targetDay + DAY_MS,
                        },
                    ],
                },
            ],
            markups: [],
        });
        const discordLink = `[外部メンバー予定](<https://example.com/?data=${incomingEncoded}>)`;

        const { container } = render(<App />);

        const targetCell = container.querySelector(`[data-day-ms="${targetDay}"]`);
        expect(targetCell).not.toBeNull();
        if (!(targetCell instanceof HTMLElement)) {
            return;
        }
        fireEvent.pointerDown(targetCell, { pointerType: "mouse" });
        fireEvent.pointerUp(targetCell);
        fireEvent.click(targetCell);
        const availableBtn = screen.getAllByRole("button", { name: "空いてる" })[0];
        if (availableBtn) {
            fireEvent.click(availableBtn);
        }
        expect(targetCell.textContent).toContain("空 1");

        fireEvent.click(screen.getByRole("button", { name: "メニューを開く" }));
        fireEvent.click(screen.getByRole("button", { name: "マージ" }));

        const dialog = screen.getByRole("dialog", { name: "マージ" });
        expect(dialog).toBeDefined();
        expect(dialog.className).toContain("relative");
        expect(screen.queryByText("同一メンバーの予定が重複した場合の方針")).toBeNull();

        const textarea = screen.getByLabelText("マージするカレンダー");
        expect(textarea.getAttribute("placeholder")).toBe("ここにカレンダーをペースト...");
        fireEvent.change(textarea, { target: { value: discordLink } });

        await waitFor(() => {
            expect(container.querySelector('[data-recognized-chip="true"]')).not.toBeNull();
        });
        expect(screen.getByText("外部メンバー予定")).toBeDefined();

        fireEvent.click(screen.getByRole("button", { name: "取り込み候補をキャンセル" }));
        expect(container.querySelector('[data-recognized-chip="true"]')).toBeNull();

        fireEvent.change(screen.getByLabelText("マージするカレンダー"), {
            target: { value: discordLink },
        });
        await waitFor(() => {
            expect(container.querySelector('[data-recognized-chip="true"]')).not.toBeNull();
        });

        fireEvent.click(screen.getByRole("button", { name: "取り込む" }));
        expect(container.querySelector('[data-merge-conflict="true"]')).not.toBeNull();

        fireEvent.click(screen.getByRole("button", { name: /取り込む予定で上書き/ }));
        await waitFor(() => {
            expect(screen.queryByRole("dialog", { name: "マージ" })).toBeNull();
        });
        expect(targetCell.textContent).toContain("不可 1");
    });

    it("下部白色トーストが左右スワイプで即消去でき、共有画面でDiscord記法コピーとMBリングメータが表示される", async () => {
        const writeTextMock = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: { writeText: writeTextMock },
        });

        const { container } = render(<App />);

        fireEvent.click(screen.getByRole("button", { name: "共有" }));
        const shareDrawer = screen.getByRole("complementary", { name: "共有" });
        expect(shareDrawer).toBeDefined();
        const capacityLabel = container.querySelector('[data-share-capacity="true"]');
        expect(capacityLabel?.textContent).toMatch(/MB$/);

        const copyBtn = screen.getByRole("button", { name: "コピー" });
        fireEvent.click(copyBtn);

        await waitFor(() => {
            expect(writeTextMock).toHaveBeenCalledTimes(1);
        });
        expect(writeTextMock.mock.calls[0]?.[0]).toMatch(
            /^\[無題のカレンダー\]\(<https?:\/\/.+>\)$/,
        );

        const toast = container.querySelector('[data-bottom-toast="true"]');
        expect(toast).not.toBeNull();
        if (toast instanceof HTMLElement) {
            expect(toast.className).toContain("bg-white");
            fireEvent.pointerDown(toast, { clientX: 100 });
            fireEvent.pointerMove(toast, { clientX: 170 });
            fireEvent.pointerUp(toast, { clientX: 170 });
            expect(container.querySelector('[data-bottom-toast="true"]')).toBeNull();
        }

        fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
        await waitFor(() => {
            expect(screen.queryByRole("complementary", { name: "共有" })).toBeNull();
        });
    });

    it("日付クリックで選択モードを開き、空いてる・空いてない・確定・消去の入力とURL同期ができる", async () => {
        const { container } = render(<App />);
        const tomorrowStart = getLocalDayStartMs(Date.now()) + DAY_MS;
        const targetCell = container.querySelector(`[data-day-ms="${tomorrowStart}"]`);
        expect(targetCell).not.toBeNull();
        if (!(targetCell instanceof HTMLElement)) {
            return;
        }

        fireEvent.pointerDown(targetCell, { pointerType: "mouse", clientX: 10, clientY: 10 });
        fireEvent.pointerUp(targetCell);
        fireEvent.click(targetCell);

        const availableButtons = screen.getAllByRole("button", { name: "空いてる" });
        const firstAvailable = availableButtons[0];
        expect(firstAvailable).toBeDefined();
        if (firstAvailable) {
            fireEvent.click(firstAvailable);
        }

        expect(targetCell.textContent).toContain("空 1");
        await waitFor(() => {
            expect(window.location.search).toContain("data=");
        });

        fireEvent.pointerDown(targetCell, { pointerType: "mouse", clientX: 10, clientY: 10 });
        fireEvent.pointerUp(targetCell);
        fireEvent.click(targetCell);

        const unavailableButtons = screen.getAllByRole("button", { name: "空いてない" });
        const firstUnavailable = unavailableButtons[0];
        if (firstUnavailable) {
            fireEvent.click(firstUnavailable);
        }
        expect(targetCell.textContent).toContain("不可 1");

        fireEvent.pointerDown(targetCell, { pointerType: "mouse", clientX: 10, clientY: 10 });
        fireEvent.pointerUp(targetCell);
        fireEvent.click(targetCell);

        const markupButtons = screen.getAllByRole("button", { name: "確定" });
        const firstMarkup = markupButtons[0];
        if (firstMarkup) {
            fireEvent.click(firstMarkup);
        }
        expect(targetCell.textContent).toContain("確定");

        fireEvent.pointerDown(targetCell, { pointerType: "mouse", clientX: 10, clientY: 10 });
        fireEvent.pointerUp(targetCell);
        fireEvent.click(targetCell);

        const clearButtons = screen.getAllByRole("button", { name: "消去" });
        const firstClear = clearButtons[0];
        if (firstClear) {
            fireEvent.click(firstClear);
        }
        expect(targetCell.textContent).not.toContain("確定");
        expect(targetCell.textContent).not.toContain("不可 1");
    });

    it("別メンバーの予定を含む共有URLに対して空いてるを登録すると候補日時が自動抽出される", async () => {
        const targetDay = getLocalDayStartMs(Date.now()) + 2 * DAY_MS;
        const encoded = await encodeCalendarData({
            title: "共有テスト",
            members: [
                {
                    discordId: "100000000000000001",
                    intervals: [
                        {
                            type: "available",
                            startMs: targetDay,
                            endMs: targetDay + DAY_MS,
                        },
                    ],
                },
            ],
            markups: [],
        });
        window.history.replaceState(null, "", `/?data=${encoded}`);

        const { container } = render(<App />);
        await waitFor(() => {
            expect(screen.getByText("共有テスト")).toBeDefined();
        });

        const targetCell = container.querySelector(`[data-day-ms="${targetDay}"]`);
        expect(targetCell).not.toBeNull();
        if (!(targetCell instanceof HTMLElement)) {
            return;
        }

        fireEvent.pointerDown(targetCell, { pointerType: "mouse" });
        fireEvent.pointerUp(targetCell);
        fireEvent.click(targetCell);
        const availableBtn = screen.getAllByRole("button", { name: "空いてる" })[0];
        if (availableBtn) {
            fireEvent.click(availableBtn);
        }

        expect(targetCell.textContent).toContain("空 2");
        expect(screen.queryByText("全員が集まれる候補日はまだありません。")).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "集まれる日候補" }));
        const drawer = screen.getByRole("complementary", { name: "全員が集まれる日" });
        expect(drawer).toBeDefined();
        expect(drawer.textContent).toContain("終日");
    });

    it("操作ガイド・ヘッダ操作ボタン・時刻プルダウン・スマート星が存在せず、マルチカーソル中も全つまみが表示される", async () => {
        const { container } = render(<App />);

        expect(screen.queryByText(/操作ガイド/)).toBeNull();
        expect(screen.queryByRole("button", { name: "今月へ" })).toBeNull();

        const todayStart = getLocalDayStartMs(Date.now());
        const todayCell = container.querySelector(`[data-day-ms="${todayStart}"]`);
        expect(todayCell).not.toBeNull();
        if (todayCell instanceof HTMLElement && ceilToQuarterHour(Date.now()) > todayStart) {
            expect(todayCell.querySelector('[data-today-past-overlay="true"]')).not.toBeNull();
        }

        const day1 = todayStart + DAY_MS;
        const day2 = getLocalDayStartMs(Date.now()) + 3 * DAY_MS;
        const cell1 = container.querySelector(`[data-day-ms="${day1}"]`);
        const cell2 = container.querySelector(`[data-day-ms="${day2}"]`);
        expect(cell1).not.toBeNull();
        expect(cell2).not.toBeNull();
        if (!(cell1 instanceof HTMLElement) || !(cell2 instanceof HTMLElement)) {
            return;
        }

        fireEvent.pointerDown(cell1, { pointerType: "mouse" });
        fireEvent.pointerUp(cell1);
        fireEvent.click(cell1);

        const header = container.querySelector("header");
        expect(header).not.toBeNull();
        if (header instanceof HTMLElement) {
            expect(header.className).toContain("bg-[var(--accent-color)]");
            expect(header.textContent).toContain("1日を選択中");
            expect(header.textContent).not.toContain("範囲選択モード");
            expect(header.textContent).not.toContain("終日");
            expect(header.textContent).not.toContain("〜");
            expect(header.querySelectorAll("button").length).toBe(1);
        }

        expect(container.querySelectorAll('[data-handle-time-pill="true"]').length).toBe(0);

        const startHandle = screen.getByRole("button", { name: "開始時刻ハンドルをドラッグ" });
        fireEvent.pointerDown(startHandle, { clientX: 10, clientY: 10 });
        expect(container.querySelectorAll('[data-handle-time-pill="true"]').length).toBeGreaterThan(
            0,
        );
        fireEvent.pointerUp(window);
        expect(container.querySelectorAll('[data-handle-time-pill="true"]').length).toBe(0);

        await new Promise((resolve) => setTimeout(resolve, 260));

        expect(container.querySelectorAll("main select").length).toBe(0);
        expect(
            screen.queryByRole("button", { name: "スマートマルチカーソル展開ハンドル" }),
        ).toBeNull();

        const toolbar = container.querySelector('[data-selection-toolbar="true"]');
        expect(toolbar).not.toBeNull();
        if (toolbar instanceof HTMLElement) {
            expect(cell1.contains(toolbar)).toBe(true);
            const innerRow = toolbar.firstElementChild;
            expect(innerRow).not.toBeNull();
            if (innerRow instanceof HTMLElement) {
                expect(innerRow.className).not.toContain("bg-[var(--surface-elevated)]");
                expect(innerRow.className).not.toContain("border");
            }
        }

        const availableBtn = screen.getByRole("button", { name: "空いてる" });
        const unavailableBtn = screen.getByRole("button", { name: "空いてない" });
        const markupBtn = screen.getByRole("button", { name: "確定" });
        const clearBtn = screen.getByRole("button", { name: "消去" });
        expect(availableBtn.textContent).toBe("");
        expect(unavailableBtn.textContent).toBe("");
        expect(markupBtn.textContent).toBe("");
        expect(clearBtn.textContent).toBe("");
        expect(availableBtn.className).not.toContain("border");
        expect(unavailableBtn.className).not.toContain("border");
        expect(markupBtn.className).not.toContain("border");
        expect(clearBtn.className).not.toContain("border");
        expect(availableBtn.style.animation).toContain("cubic-bezier(0.34, 1.56, 0.64, 1)");
        expect(unavailableBtn.style.animation).toContain("45ms");
        expect(markupBtn.style.animation).toContain("90ms");
        expect(clearBtn.style.animation).toContain("135ms");

        fireEvent.pointerDown(cell2, { pointerType: "mouse" });
        fireEvent.pointerUp(cell2);
        fireEvent.click(cell2);

        const movedToolbar = container.querySelector('[data-selection-toolbar="true"]');
        expect(movedToolbar).not.toBeNull();
        if (movedToolbar instanceof HTMLElement) {
            expect(cell2.contains(movedToolbar)).toBe(true);
        }

        if (header instanceof HTMLElement) {
            expect(header.textContent).toContain("2日を選択中");
        }
        expect(screen.getAllByRole("button", { name: "開始時刻ハンドルをドラッグ" }).length).toBe(
            2,
        );
        expect(screen.getAllByRole("button", { name: "終了時刻ハンドルをドラッグ" }).length).toBe(
            2,
        );

        fireEvent.pointerDown(cell1, { pointerType: "mouse" });
        fireEvent.pointerUp(cell1);
        fireEvent.click(cell1);
        fireEvent.pointerDown(cell2, { pointerType: "mouse" });
        fireEvent.pointerUp(cell2);
        fireEvent.click(cell2);

        expect(screen.queryByRole("button", { name: "選択を解除" })).toBeNull();
        if (header instanceof HTMLElement) {
            expect(header.className).toContain("bg-[var(--surface-elevated)]");
        }
    });
});
