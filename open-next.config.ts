import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";

export default defineCloudflareConfig({
  // Without this every request re-renders the page. KV because R2 isn't enabled on this account.
  incrementalCache: kvIncrementalCache,
  // Without this, /api/revalidate silently purges nothing.
  tagCache: d1NextTagCache,
  queue: "direct",
});
