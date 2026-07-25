#!/usr/bin/env bun
// Regression test for the iOS 26 collapsed-nav-bar backfill (boxscan #814).
// SwiftUI toolbars with trailing/principal items come back from `idb ui describe-all`
// as a childless AXGroup; snapshot.ts must recover the buttons via describe-point probes.
// Requires: booted sim with com.boxely.app installed (QA account signed in).
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

async function main() {
  const transport = new StdioClientTransport({
    command: "bun",
    args: ["run", new URL("../src/server.ts", import.meta.url).pathname],
  });
  const client = new Client({ name: "navbar_backfill", version: "0.0.1" }, { capabilities: {} });
  await client.connect(transport);

  const call = async (name: string, args: any = {}) => {
    const r: any = await client.callTool({ name, arguments: args });
    const text = (r.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n");
    if (r.isError) throw new Error(`${name} failed: ${text}`);
    return text;
  };

  let pass = 0;
  const expect = (cond: boolean, label: string) => {
    if (cond) { pass++; console.log(`✓ ${label}`); }
    else { console.error(`✗ ${label}`); process.exitCode = 1; }
  };

  await call("launch_app", { bundle_id: "com.boxely.app", foreground_if_running: true });
  await call("await_quiescent", { timeout_ms: 8000 });

  // ManageLocationsView: trailing "+" ToolbarItem
  await call("snapshot", {});
  await call("tap", { id: "tab_settings" });
  await call("snapshot", {});
  await call("tap", { id: "settings_manage_locations_row" });
  await call("await_quiescent", { timeout_ms: 5000 });
  const locations = await call("snapshot", {});
  expect(locations.includes("manage_locations_add_button"), "ManageLocations: trailing + button recovered");
  const t0 = Date.now();
  await call("snapshot", { force: true });
  console.log(`  (backfilled snapshot took ${Date.now() - t0}ms)`);

  // ContainerDetailView: back + share + more ToolbarItems
  const found = await call("find", { labelContains: "Back" });
  await call("tap", { ref: found.match(/\be\d+/)![0] });
  await call("snapshot", {});
  await call("tap", { id: "tab_boxes" });
  const boxes = await call("snapshot", {});
  const row = boxes.match(/#(boxes_container_row_[A-Z0-9-]+)/);
  expect(!!row, "Boxes list has a container row");
  await call("tap", { id: row![1] });
  await call("await_quiescent", { timeout_ms: 5000 });
  const detail = await call("snapshot", {});
  expect(detail.includes("container_detail_screen"), "ContainerDetail: back button recovered");
  expect(detail.includes("container_detail_share_button"), "ContainerDetail: share button recovered");
  expect(detail.includes("container_detail_more_button"), "ContainerDetail: more button recovered");

  // NotificationsSettingsView: leading-only bar (never collapsed) — no duplicates introduced
  await call("find", { labelContains: "Back" });
  await call("tap", { id: "container_detail_screen" });
  await call("snapshot", {});
  await call("tap", { id: "tab_settings" });
  await call("snapshot", {});
  await call("tap", { id: "settings_notifications_row" });
  await call("await_quiescent", { timeout_ms: 5000 });
  const notif = await call("snapshot", {});
  const backCount = (notif.match(/notifications_back_button/g) ?? []).length;
  expect(backCount === 1, `Notifications: back button appears exactly once (got ${backCount})`);

  await client.close();
  console.log(`\n${process.exitCode ? "FAILED" : "PASSED"} (${pass} checks)`);
}

main().catch((e) => { console.error("FAILED", e); process.exit(1); });
