# Processes pane

A sidebar list of the servers and other long-running programs running in your terminals,
grouped by space like the Agents list, so you can find the tab a server is in and jump to it.

![Processes](preview.png)

## What you see

- A block in the sidebar, under Agents in a clone of `main` (`sidebar-lists` column, weight 1,
  min 90 px). Text 13 px.
- A heading row, 30 px high, margin 8 px sides and 6 px top, padding 8 px: `Processes` in
  11.5 px medium, `theme().dim`, followed by the count in the same color at 0.8 opacity
  (hidden when 0).
- With nothing running: `Servers and other long-running programs show up here.` in 12 px,
  dim, 16 px side padding, 18 px line height.
- Under it, a scrolling list (8 px side padding, scrollbar on hover) of groups, one per space
  in `spaces()` order, then `No space` for terminals without a space:
  - Group heading: 26 px high, 4 px top margin, 8 px padding, radius 7, 11.5 px medium, the
    space's name; `theme().foreground` for the active space, else dim. Folded, it shows the
    item count and a `chevron-right` on the right.
  - Rows: 30 px high, padding 8, gap 7, radius 7. The program's icon (15 px; Herdr's
    `program.icon`, tinted when `tint`; `icons/program.svg` in dim when none), then the short
    command line in foreground, truncating, then `· <tab>` in dim (max 96 px): the tab's name
    if it has one, else `Tab N` (its position in the space). A remote terminal adds its
    machine name in 10 px dim. On the right, the age in 11.5 px dim: `<1m`, `5m`, `3h`, `2d`.
  - The focused pane's row has `theme().selected` behind it; rows take `theme().hover` on hover.
- Narrower than 160 px (a folded sidebar rail): no heading or groups, just one centered
  36 × 26 px cell per process with its icon.

## How it behaves

- A terminal is listed when it's live and its foreground process (`terminal.foreground`) has a
  pid, isn't a shell (Herdr's `program.shell`, or a name like zsh/bash/fish, including
  `-zsh`), isn't an agent (`program.agent`, or an agent report), and isn't ignored. The
  ignore list (editors, pagers, monitors, git TUIs, multiplexers, ssh, file managers) is
  matched against `program.key`, the process name and the basename of `argv[0]`.
- It appears once it has been seen for `min_seconds` (default 10). First-seen times are kept
  per `<address>:<pid>` in the mod's `localStorage` (`seen`), so ages survive a restart; a new
  pid in the same terminal starts again. Entries for processes no longer running are dropped.
- Rows in a group are oldest first.
- Command lines: `argv[0]`'s basename; for an interpreter (node, bun, deno, ruby, python[3],
  perl, php) followed by a non-flag argument, that argument becomes the program, cut to its
  basename when absolute or in `node_modules` (`node …/.bin/vite --port 3036` → `vite --port
  3036`). The home folder shows as `~`, and arguments with spaces are quoted.
- Clicking a row runs `pane.focus {terminal}`, which switches space and tab as needed. A
  terminal with no pane runs `terminal.peek {terminal}`.
- Hovering a row replaces the age with a ■ button (13 px, tooltip `Stop (sends Ctrl-C)`) that
  runs `terminal.send_key {keys: "ctrl-c", terminal}`.
- Clicking a group heading folds or unfolds it (for the session only).
- Tooltips: the full command line, `<space> · <tab>`, branch, folder and machine, one per line.
- The list redraws by itself when Herdr's data changes. A 5 s timer, which does nothing while
  the window is hidden, redraws only when the set of listed processes or their ages changed
  (bringing a process in once it reaches `min_seconds`).

## Built from

- `mods/processes-pane/`: `mod.json` (`{"place": "none", "title": "Processes"}`), `main.js` (the
  view), `list.js` (which terminals count, command lines, ages, grouping; no Herdr imports so
  Node can test it), `stop.svg` (a rounded square, stroke `currentColor`).
- `herdr` functions: `terminals()` (`foreground.{argv,name,pid,cwd}`, `program`, `labels`
  `herdr.space`/`herdr.tab`, `state`, `report`), `panes()` (pane, tab, branch, focused),
  `spaces()` (order, names, tabs), `home()`, `props()`, `theme()`, `window()`, `checking()`.
- Commands: `pane.focus`, `terminal.peek`, `terminal.send_key`.
- Shipped art: `icons/program.svg`, `mods/workspace-chrome/chevron-right.svg`.
- Props: `min_seconds` (number), `ignore` (replaces the list), `also_ignore` (adds to it).

## Watch out

- `herdr-app check` has no terminals, so the list is always empty there and rows never
  render: test in a window, and type-check (`tsc` with `checkJs`, strict) to catch wrong
  builder calls such as `flex_shrink()` without its number.
- Herdr types `terminals()` as `Record<string, any>`: check each entry's fields before use
  (`asTerminal` in `list.js`) rather than casting, so one odd entry can't break the view.
- A `terminals()` entry's `program` follows the foreground program, so a shell running
  `claude` is an agent and stays out.
- Background jobs (`&`) and programs agents start aren't foreground processes and aren't seen.
- Herdr gives no process start time; ages are from when the mod first saw the process.
- Don't write `localStorage` while `checking()`.
- The rail is detected from the block's own width (`on_size_change`), not the layout, so the
  mod works in any sidebar.

## Done when

- `npm test` passes and `herdr-app check mods/processes-pane` passes.
- Starting `python3 -m http.server` in a tab: after about 10 s it shows under that space as
  `python3 -m http.server · Tab N` with `<1m`, and the heading count goes up by one.
- Clicking it from another space switches to that space and focuses the server's pane.
- Hovering shows ■; clicking it stops the server, and the row goes.
- `nvim`, a plain shell and Claude Code never show.
- Folding the sidebar to a rail shows the server's icon alone; clicking it still jumps there.
