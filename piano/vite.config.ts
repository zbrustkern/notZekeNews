import { defineConfig } from "vite";

// For local account integration tests. Production routing lives in firebase.json.
const proxy = { "/api/aria": "http://127.0.0.1:3100" };
export default defineConfig({ server: { proxy }, preview: { proxy } });
