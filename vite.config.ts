import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: "127.0.0.1",
    proxy: Object.fromEntries(["/api", "/l", "/schema", "/privacy", "/terms", "/format"].map((path) => [path, {
      target: "http://127.0.0.1:5180",
      changeOrigin: false,
      configure(proxy) {
        proxy.on("proxyReq", (proxyReq, req) => {
          if (req.headers.host) proxyReq.setHeader("host", req.headers.host);
        });
      },
    }])),
  },
  build: { outDir: "dist", emptyOutDir: true, sourcemap: false },
});
