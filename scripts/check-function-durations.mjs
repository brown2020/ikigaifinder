import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Check resolved layout inheritance, not just the exports in individual source files.
const routes = JSON.parse(readFileSync(".next/app-path-routes-manifest.json", "utf8"));
const { functions } = JSON.parse(readFileSync(".next/server/functions-config-manifest.json", "utf8"));

for (const [entry, route] of Object.entries(routes)) {
  if (route.startsWith("/_") || !(entry.endsWith("/page") || route.startsWith("/api/"))) continue;

  let minimum = 60;
  if (["/api/media", "/api/downloadImage", "/api/admin/users/[uid]/cover", "/api/admin/users/[uid]/render", "/api/admin/users/[uid]/render/ocr"].includes(route)) minimum = 120;
  if (["/admin", "/api/account", "/api/admin/users"].includes(route) || /^\/generate-ikigai(?:\/|$)/.test(route)) minimum = 300;
  const duration = functions[route]?.maxDuration;
  assert.ok(duration >= minimum, `${route}: expected at least ${minimum}s, got ${duration ?? "host default"}`);
}
