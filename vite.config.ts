import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

export default defineConfig({
  plugins: [solid(), tailwindcss()],
  // Con `npm run dev`, la API la sirve `wrangler pages dev` en el puerto 8788.
  server: { proxy: { "/api": "http://localhost:8788" } },
});
