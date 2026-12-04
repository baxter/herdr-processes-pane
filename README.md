# Processes pane for Herdr

A sidebar list of the servers and other long-running programs in your terminals, grouped by
space, like Herdr's Agents list. Start `bin/rails server` in one worktree and `vite` in
another, and you can see where each one is and jump straight to its tab.

![Processes](preview.png)

- Every terminal whose foreground program isn't a shell, an agent or an interactive tool
  (editors, pagers, `htop`, `lazygit`, `ssh`…) shows up once it has run for 10 seconds.
- Rows are grouped under their space. Each one shows the program's icon, a short command line
  (`vite --port 3036`, `bin/rails server`), the tab it's in and how long it has been running.
  Hover for the full command, branch and folder.
- Click a row to focus its pane, in whichever space it's in. A terminal with no pane
  (`hc run --bg`) opens as a peek.
- Hover a row and click ■ to send it Ctrl-C.
- Click a space's heading to fold it.

The mod reads Herdr's own terminal list. It doesn't reach the network, run programs or read
files. The ■ button presses Ctrl-C in that terminal (`terminal.send_key`).

## Install

1. Copy `mods/processes-pane` into `~/.config/herdr-app/mods/`.
2. Add it to your layout's sidebar (`~/.config/herdr-app/layouts/<your layout>.json`). In a
   clone of Herdr's `main`, append it to the `sidebar-lists` column, after `agents`:

   ```json
   { "id": "processes", "type": "block", "size": { "weight": 1 }, "min": 90,
     "content": { "mod": "processes-pane" } }
   ```

   Herdr's shipped layouts are read-only, so if you use one, clone it first
   (`herdr-app do layout.clone '{"name":"main","as":"my-main"}'`).
3. Run `herdr-app check ~/.config/herdr-app/mods/processes-pane`.

## Options

Set these in the block's `content.props`:

| Prop | Default | |
|---|---|---|
| `min_seconds` | `10` | How long a program runs before it's listed. `0` lists it at once. |
| `also_ignore` | `[]` | More programs to leave out, by process name or Herdr program key, e.g. `["watch"]`. |
| `ignore` | editors, pagers, monitors, git TUIs, multiplexers, `ssh` | Replaces the built-in list (see `DEFAULT_IGNORE` in `list.js`). |

```json
"content": { "mod": "processes-pane", "props": { "min_seconds": 30, "also_ignore": ["watch"] } }
```

## Limits

- Only a terminal's **foreground** program counts. A server started with `&`, or one an agent
  runs in the background, isn't seen.
- Herdr doesn't report when a process started, so the age counts from when the list first saw
  it. It's kept across restarts of Herdr (by terminal and process id).
- A program started inside `tmux` or over `ssh` shows as that, and is ignored by default.

## Development

`npm test` runs the tests for `list.js` (which terminals count, command lines, grouping) with
Node's built-in runner. `main.js` needs Herdr, so check it with `herdr-app check`. While
working on it, symlink the folder into Herdr:
`ln -s "$PWD/mods/processes-pane" ~/.config/herdr-app/mods/processes-pane`.

`npm run typecheck` checks the mod against Herdr's API with TypeScript in full strict mode
(`tsconfig.json`; run `npm install` first). It catches mistakes `herdr-app check` can't,
because check mode has no terminals and never draws a row. Herdr's API types are in the
`gpui-kit.d.ts` Herdr writes into the mod folder, which is gitignored, so the type check only
works once the mod is installed in Herdr (the symlink above does that). CI runs the tests only.

## License

MIT. See [LICENSE](LICENSE).
