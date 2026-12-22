import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Pilot requests must never invalidate or populate production caches.
export default defineCloudflareConfig();
