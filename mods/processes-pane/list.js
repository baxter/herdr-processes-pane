// Which terminals count as a running process, what to call them, and how to group them.
// No Herdr imports at run time: main.js passes Herdr's data in, so this runs under
// `node --test` too. The JSDoc types do use Herdr's, for `npm run typecheck`.

/** @typedef {import("herdr").PaneInfo} PaneInfo */
/** @typedef {import("herdr").SpaceInfo} SpaceInfo */
/** @typedef {import("herdr").Program} Program */

/**
 * The process in a terminal's foreground, as Herdr's core reports it.
 * @typedef {object} Foreground
 * @property {string[]} argv
 * @property {string} name
 * @property {number} pid
 * @property {string | null} [cwd]
 */

/**
 * The fields of a `terminals()` entry this mod reads. Herdr types `terminals()` loosely
 * (`Record<string, any>`), so they're spelled out here.
 * @typedef {object} Terminal
 * @property {string} address Bare (`t1`) on this computer, `<machine>/t1` on another.
 * @property {string} state `"live"` while it runs.
 * @property {string | null} [cwd]
 * @property {Record<string, string>} [labels] `herdr.space` and `herdr.tab` place it.
 * @property {Program | null} [program] Follows the foreground program.
 * @property {unknown} [report] An agent's own status report.
 * @property {Foreground | null} [foreground]
 */

/**
 * One row of the list.
 * @typedef {object} ProcessItem
 * @property {string} address
 * @property {string | null} machine
 * @property {string} command
 * @property {Program | null} program
 * @property {string | null} pane
 * @property {boolean} focused
 * @property {string | null} tab
 * @property {string | null} cwd
 * @property {string | null} branch
 * @property {number} since
 * @property {string} age
 */

/**
 * A space's processes, or `"none"` for terminals in no space.
 * @typedef {object} ProcessGroup
 * @property {string} id
 * @property {string} name
 * @property {SpaceInfo | null} space
 * @property {ProcessItem[]} items
 */

/** Terminal address and pid -> when the list first saw that process (epoch ms). @typedef {Record<string, number>} Seen */

/** @param {unknown} v @returns {v is Record<string, unknown>} */
const isObject = v => typeof v === "object" && v !== null && !Array.isArray(v);
/** @param {unknown} v */
const str = v => typeof v === "string" ? v : null;

/**
 * Herdr gives `terminals()` entries no fixed shape, so this checks the fields the list reads
 * and returns a typed Terminal, or null when the entry isn't usable (no address or state).
 * A malformed foreground or program just counts as none.
 * @param {unknown} raw
 * @returns {Terminal | null}
 */
export function asTerminal(raw) {
  if (!isObject(raw)) return null;
  const address = str(raw.address), state = str(raw.state);
  if (address === null || state === null) return null;
  /** @type {Record<string, string>} */
  const labels = {};
  if (isObject(raw.labels)) for (const [k, v] of Object.entries(raw.labels)) if (typeof v === "string") labels[k] = v;
  const fg = raw.foreground;
  const argv = isObject(fg) && Array.isArray(fg.argv) && fg.argv.every(a => typeof a === "string") ? fg.argv : null;
  const foreground = isObject(fg) && argv && typeof fg.pid === "number"
    ? { argv, pid: fg.pid, name: str(fg.name) ?? argv[0] ?? "", cwd: str(fg.cwd) }
    : null;
  const p = raw.program;
  const program = isObject(p) && typeof p.key === "string" && typeof p.name === "string"
    ? /** @type {Program} */ ({
      key: p.key, name: p.name, icon: str(p.icon), tint: p.tint === true, tile: str(p.tile),
      color: str(p.color), shell: p.shell === true, agent: p.agent === true,
    })
    : null;
  return { address, state, cwd: str(raw.cwd), labels, program, report: raw.report ?? null, foreground };
}

const SHELLS = new Set(["sh", "bash", "zsh", "fish", "dash", "ksh", "tcsh", "csh", "nu", "xonsh", "pwsh", "elvish"]);

// Interactive tools you sit in rather than leave running: editors, pagers, monitors, git
// TUIs, multiplexers and remote shells. Matched against Herdr's program key and the
// process name. A layout replaces this with `props.ignore`, or adds to it with `props.also_ignore`.
/** @type {readonly string[]} */
export const DEFAULT_IGNORE = [
  "nvim", "vim", "vi", "hx", "helix", "nano", "micro", "emacs", "kak",
  "less", "more", "man", "bat",
  "top", "htop", "btop", "glances",
  "lazygit", "tig", "gitui",
  "tmux", "screen", "zellij", "ssh", "mosh", "et",
  "fzf", "yazi", "ranger", "nnn", "lf",
];

// Interpreters whose first argument is the real program: `node …/.bin/vite` is `vite`.
const INTERPRETERS = new Set(["node", "bun", "deno", "ruby", "python", "python3", "perl", "php"]);

export const MIN_SECONDS = 10;

/** @param {string | null | undefined} s */
const base = s => String(s ?? "").split("/").pop() ?? "";

/**
 * The process's command line, short: the program's own name, home as ~, and node_modules/.bin
 * or absolute paths cut to their last part when they're the program being run.
 * @param {readonly string[] | null | undefined} argv
 * @param {string | null} home
 * @returns {string}
 */
export function commandLine(argv, home) {
  const args = (argv ?? []).map(String);
  if (!args.length) return "";
  args[0] = base(args[0]);
  if (INTERPRETERS.has(args[0].replace(/[\d.]+$/, "")) && args[1] && !args[1].startsWith("-")) {
    args.shift();
    if (args[0].startsWith("/") || args[0].includes("node_modules/")) args[0] = base(args[0]);
  }
  /** @param {string} s */
  const tilde = s => home && (s === home || s.startsWith(home + "/")) ? "~" + s.slice(home.length) : s;
  return args.map(tilde).map(a => /\s/.test(a) ? JSON.stringify(a) : a).join(" ");
}

/**
 * @param {Terminal} terminal
 * @param {ReadonlySet<string>} ignore Lower-case names.
 */
export function ignored(terminal, ignore) {
  const fg = terminal.foreground;
  const names = [terminal.program?.key, fg?.name, base(fg?.argv?.[0])];
  return names.some(n => Boolean(n) && ignore.has(String(n).toLowerCase()));
}

/**
 * The terminal's foreground process, when it counts as one for the list: live, with a pid,
 * and not a shell, an agent or an ignored tool. Otherwise null.
 * @param {Terminal} terminal
 * @param {ReadonlySet<string>} ignore
 * @returns {Foreground | null}
 */
export function processOf(terminal, ignore) {
  const fg = terminal.foreground;
  if (terminal.state !== "live" || !fg?.pid) return null;
  if (terminal.program?.shell || terminal.program?.agent || terminal.report) return null;
  if (SHELLS.has(String(fg.name ?? "").replace(/^-/, ""))) return null;
  return ignored(terminal, ignore) ? null : fg;
}

/**
 * @param {Terminal} terminal
 * @param {Foreground} fg
 */
export const seenKey = (terminal, fg) => `${terminal.address}:${fg.pid}`;

/**
 * First-seen times for the processes running now, keeping earlier entries for the same
 * address and pid (so a restart of Herdr keeps a server's age), dropping everything else.
 * @param {Seen} previous
 * @param {readonly Terminal[]} terminals
 * @param {ReadonlySet<string>} ignore
 * @param {number} now
 * @returns {Seen}
 */
export function trackSeen(previous, terminals, ignore, now) {
  /** @type {Seen} */
  const next = {};
  for (const t of terminals) {
    const fg = processOf(t, ignore);
    if (!fg) continue;
    const key = seenKey(t, fg);
    const before = previous[key];
    next[key] = typeof before === "number" ? before : now;
  }
  return next;
}

/** @param {number} ms */
export function age(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

/**
 * Everything the view needs, grouped by space in the sidebar's order. A terminal with no
 * pane (started with `hc run --bg`, say) still shows, in its space or under "No space".
 * @param {object} input
 * @param {readonly Terminal[]} input.terminals
 * @param {readonly PaneInfo[]} input.panes
 * @param {readonly SpaceInfo[]} input.spaces
 * @param {Seen} input.seen
 * @param {number} input.now
 * @param {string | null} input.home
 * @param {number} [input.minSeconds]
 * @param {ReadonlySet<string>} input.ignore
 * @returns {ProcessGroup[]}
 */
export function processGroups({ terminals, panes, spaces, seen, now, home, minSeconds = MIN_SECONDS, ignore }) {
  /** @type {Map<string, PaneInfo>} */
  const paneOf = new Map();
  for (const p of panes) if (p.terminal) paneOf.set(p.terminal, p);
  /** @type {Map<string, { tab: SpaceInfo["tabs"][number], space: SpaceInfo }>} */
  const tabs = new Map();
  for (const space of spaces) for (const tab of space.tabs) tabs.set(tab.id, { tab, space });
  /** @type {Map<string, ProcessGroup>} */
  const groups = new Map(spaces.map(space => [space.id, { id: space.id, name: space.name, space, items: [] }]));
  /** @type {ProcessGroup} */
  const loose = { id: "none", name: "No space", space: null, items: [] };

  for (const t of terminals) {
    const fg = processOf(t, ignore);
    if (!fg) continue;
    const since = seen[seenKey(t, fg)];
    if (typeof since !== "number" || now - since < minSeconds * 1000) continue;
    const pane = paneOf.get(t.address) ?? null;
    const place = tabs.get(pane?.tab ?? t.labels?.["herdr.tab"] ?? "");
    const spaceId = place?.space.id ?? t.labels?.["herdr.space"] ?? "";
    const group = groups.get(spaceId) ?? loose;
    group.items.push({
      address: t.address,
      machine: t.address.includes("/") ? t.address.split("/")[0] ?? null : null,
      command: commandLine(fg.argv, home) || fg.name,
      program: t.program ?? null,
      pane: pane?.pane ?? null,
      focused: Boolean(pane?.focused),
      tab: place ? (place.tab.named ? place.tab.name : `Tab ${place.tab.index}`) : null,
      cwd: fg.cwd ?? t.cwd ?? null,
      branch: pane?.branch ?? null,
      since,
      age: age(now - since),
    });
  }
  const out = [...groups.values(), loose].filter(g => g.items.length);
  for (const g of out) g.items.sort((a, b) => a.since - b.since);
  return out;
}
