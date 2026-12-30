# @nefevcore/abap-adt-workbench — ABAP Workbench for DeepSeek Harness

A VSCode-style **virtual workspace** over a live SAP system, rendered inside the
DeepSeek Harness Web UI. It is entered from an ABAP session and does two things:

1. **Preview system code** — browse destinations, search objects, list package
   members, and see every object the agent **read** in this session; open any
   object's source exactly as it is stored on the system.
2. **Review `adt_*` edits as diffs** — every `adt_object_write`,
   `adt_object_edit` and `adt_object_delete` performed in the session is
   recorded with its before/after source and opened as a unified or
   side-by-side diff. The saved source can also be compared with the last
   **active** version.

## How it fits the plugin architecture

| Half | Responsibility |
|---|---|
| Host (`lib/index.js`) | Provides the `abapWorkbench` service, keeps the per-session read/change ledgers, and serves `POST /api/abap-workbench` on the authenticated Connection channel. Owns **no** ADT protocol code. |
| `abap-adt` preset adapter | Attaches the session's live destination registry as a provider and records reads/edit diffs. Everything runs through the same destination table, policy, OCC snapshots and credentials as the `adt_*` tools. |
| Client (`client.js`) | A right-sidebar page type: activity bar, explorer/changes sidebar, editor tabs, ABAP-highlighted source and diffs. The right sidebar's **开始** guide card opens the tab. |

The Workbench bundle is a **profile-level** bundle (not a preset row) because
DSH's client module table only scans root Loader entries. It contributes a
right-sidebar page type whose card lives on the right sidebar's **开始** page;
in a session without an ABAP provider the tab body shows an empty state.

## Install

The bundle is installed like any other DSH bundle:

```
plugin_manager { action: "install_bundle", target: "<repo>/packages/dsh-abap-workbench" }
```

After installation, restart DSH once so the `abap-adt` preset plugin picks up
the capture bridge, then reload the page. The right sidebar's **开始** page
shows the **ABAP 工作台** card; opening it adds the **ABAP 工作台** tab to the
right sidebar. There is no Workbench button in the session header.

> The Workbench page is served from the installed bundle. Replacing the bundle
> code requires a DSH restart (module generation cache); a page refresh is
> enough to pick up a rebuilt `client.js` after the Host has restarted.

## Right-sidebar tab

The Workbench is a first-class right-sidebar page type, not a full-window
overlay:

- The native tab strip owns **close, drag, split and fullscreen** — leaving the
  Workbench is the ordinary tab close, and the conversation stays visible
  beside it.
- The tab is **session-scoped**: opening it in one session never adds a
  Workbench tab to another.
- Inside the pane it is a **VSCode-style workbench**: a vertical **activity
  bar** (Changes / Reads / Explorer / Search) and the Workbench's own
  **side bar** are always present; the editor fills the rest. There is no
  top-right button strip and no drawer. The side bar uses a clamped width
  (160–240 px) and can be collapsed from its header or from the activity bar's
  bottom toggle, leaving the activity bar + full-width editor.
- The right sidebar's empty **开始** page lists one card per page type; the
  Workbench contributes an **ABAP 工作台** card beside Workspace / Browser /
  Terminal, so the entry is always one click away from the sidebar. The
  session header intentionally carries no Workbench button.

## UI

- **Activity bar** — Changes (session edits), Reads (objects read in this
  session), Explorer (search / package) and a direct Search shortcut, with
  count badges; the bottom toggles the sidebar and refreshes.
- **Workbench side bar** — the selected view's list, with a header that can
  collapse the side bar or refresh; no drawer and no top-right buttons.
- **Reads** — one row per object the agent opened with `adt_object_read`:
  type, destination, description, total lines and time; clicking opens the
  source tab. The Changes view cross-links to Reads and vice versa, so the
  read set is visible without leaving the diff review.
- **Explorer** — destination picker, then a lazy **package tree**:
  `packages/` → `$TMP` / discovered or manually added packages → type folders
  (`program`, `class`, `interface`, `CDS`, `table`, …) → objects. Expanding a
  package loads its direct members and groups them by object category. The
  package root is best-effort ADT search; `$TMP` is always seeded and a package
  name can be added by hand when the backend exposes no package directory. The
  `搜索` tab remains a flat name search.
- **Favourites** — star a package or an object; starred entries appear in a
  `favourites` section at the top of the tree. Stored in browser local storage
  per destination, so they survive page reloads and sessions (they are not
  part of the Host ledger).
- **Large packages** — ADT search caps a single result set. The tree requests
  a large page (2000) and shows a truncation note when it hits that limit; the
  **object-type filter** above the tree lets you reload one type at a time
  (`class`, `program`, `CDS`, …), which is the reliable way to enumerate a
  package bigger than the backend cap.
- **Editor** — one tab per object or diff, breadcrumb, read-only system source
  with ABAP keyword/string/comment highlighting and line numbers.
- **Diff** — unified or side-by-side mode, hunk headers, `+/-` statistics,
  transport / persistence badges.
- **Live** — the pane polls the host every 4 s while open; new edits appear in
  the Changes list without reopening the Workbench.

## Limits

- Only source-representation objects are diffed (`CLAS`, `INTF`, `PROG`,
  `INCL`, `DDLS`, `DDLX`, `DCLS`, `BDEF`, `SRVD`, `FUGR`). Structured DDIC
  writes are not turned into fake source diffs.
- Edits made through `adt_batch` write parts are not captured (the batch
  boundary has no per-part before/after source).
- Captures are **best-effort**: a failed pre/post read never changes the tool
  result; the Workbench simply omits that change.
- The read/change ledger lives in the Host process and is session-keyed. A page
  refresh keeps it; restarting DSH clears it (system source itself is always
  re-readable from SAP).
- Favourites live in browser local storage, keyed by destination; clearing the
  browser profile clears them. They are a UI preference, not Host data.
- Package discovery and package member listing are ADT search based. Backends
  can cap one result set; the tree reports a truncation when it reaches its
  2000-object page and offers the object-type filter as the per-type fallback.
- History tabs are read-only. Editing remains the agent's job through the
  `adt_*` tools; the Workbench is the review surface, not an editor.

## Verify

```bash
pnpm build
node --test packages/dsh-abap-workbench/test/store.test.ts \
  packages/dsh-abap-workbench/test/plugin.test.ts \
  packages/dsh-abap-workbench/test/client.test.ts
node --check packages/dsh-abap-workbench/client.js
```

Host-side checks cover the ledger, baseline, route contract and the plugin
assembly. `client.test.ts` loads `client.js` in a VM and asserts the tab-type /
pane-body / header-action registration. A rendered browser check needs a
session on the ABAP preset; without browser control, confirm the live client
registration through the Client `Slots` inspection
(`sidebar.right.pane.tab` key `abap-workbench` and
`conversation.session.header.actions` id `abap-workbench-open` — and the
absence of a `shell.overlay` occupant).
