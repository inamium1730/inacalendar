import fs from "node:fs/promises";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
    base: "./",
    plugins: [
        {
            name: "async-clean-outdir",
            async buildStart() {
                await fs.rm(path.resolve(process.cwd(), "dist"), {
                    recursive: true,
                    force: true,
                });
            },
        },
        react(),
        tailwindcss(),
    ],
    build: {
        emptyOutDir: false,
    },
    test: {
        environment: "node",
        include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    },
});
