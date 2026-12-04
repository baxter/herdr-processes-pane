// Processes: the servers and other long-running programs in your terminals, grouped by
// space, like the Agents list. Click one to go to its pane.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, home, panes, props, run, spaces, terminals, theme, window } from "herdr";
import { DEFAULT_IGNORE, MIN_SECONDS, asTerminal, processGroups, trackSeen } from "./list.js";

/** @typedef {import("./list.js").Terminal} Terminal */
/** @typedef {import("./list.js").Seen} Seen */
/** @typedef {import("./list.js").ProcessItem} ProcessItem */
/** @typedef {import("./list.js").ProcessGroup} ProcessGroup */
/** @typedef {import("herdr").Program} Program */
/** @typedef {`#${string}`} Color */
/** The theme colors this mod uses. @typedef {{ foreground: Color, dim: Color, hover: Color, selected: Color }} Theme */
/** @typedef {{ ignore: Set<string>, minSeconds: number }} Options */

const RAIL = 160; // Narrower than this, the sidebar is a rail: icons only, as Herdr's lists do.

// Herdr's types give theme() as Record<string, string>; every theme has these colors, as #rrggbb[aa].
const colors = () => /** @type {Theme} */ (/** @type {unknown} */ (theme()));

// Herdr types terminals() as Record<string, any>: asTerminal checks each one.
const liveTerminals = () => terminals().map(asTerminal).filter(t => t !== null);

/** @returns {Seen} */
function readSeen() {
  try {
    /** @type {unknown} */
    const value = JSON.parse(localStorage.getItem("seen") ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    /** @type {Seen} */
    const seen = {};
    for (const [key, at] of Object.entries(value)) if (typeof at === "number") seen[key] = at;
    return seen;
  } catch { return {}; }
}

/** @param {unknown} value */
const names = value => Array.isArray(value) ? value.filter(s => typeof s === "string").map(s => s.toLowerCase()) : [];

/** The block's props: `ignore` replaces the default list, `also_ignore` adds to it. @returns {Options} */
function options() {
  /** @type {{ ignore?: unknown, also_ignore?: unknown, min_seconds?: unknown }} */
  const p = props() ?? {};
  const ignore = new Set([...(Array.isArray(p.ignore) ? names(p.ignore) : DEFAULT_IGNORE), ...names(p.also_ignore)]);
  const min = p.min_seconds;
  return { ignore, minSeconds: typeof min === "number" && Number.isFinite(min) && min >= 0 ? min : MIN_SECONDS };
}

/**
 * @param {Program | null} program
 * @param {number} size
 * @param {Theme} t
 */
function programIcon(program, size, t) {
  if (!program?.icon) return svg("icons/program.svg").size(size).flex_none().text_color(t.dim);
  return program.tint ? svg(program.icon).size(size).flex_none().text_color(t.foreground) : image(program.icon).size(size).flex_none();
}

export default class Processes extends View {
  /** Not during `herdr-app check`: it mustn't write the real localStorage. */
  persist = false;
  /** @type {Seen} */
  seen = {};
  /** Spaces whose group is folded, for this session. @type {Set<string>} */
  folded = new Set();
  /** @type {string | null} */
  hovered = null;
  width = Infinity;
  /** What the last render showed, so the timer can tell when it's out of date. */
  shown = "";

  /**
   * @override
   * @param {unknown} _props
   * @param {import("gpui-kit").Context} cx
   */
  init(_props, cx) {
    if (checking()) return;
    this.persist = true;
    this.seen = readSeen();
    // Live data redraws the list by itself; this only brings in a process once it has run
    // for min_seconds, and moves the ages on. Nothing to do while the window is hidden.
    cx.timer.every(5000, cx => {
      if (window()?.visible && this.signature(this.groups()) !== this.shown) cx.notify();
    });
  }

  /** Updates first-seen times from what's running now, saves them when they changed, and groups. */
  groups() {
    const { ignore, minSeconds } = options();
    const all = liveTerminals(), now = Date.now();
    const seen = trackSeen(this.seen, all, ignore, now);
    if (Object.keys(seen).join() !== Object.keys(this.seen).join()) {
      this.seen = seen;
      if (this.persist) localStorage.setItem("seen", JSON.stringify(seen));
    }
    return processGroups({ terminals: all, panes: panes(), spaces: spaces(), seen, now, home: home(), minSeconds, ignore });
  }

  /** @param {ProcessGroup[]} groups */
  signature(groups) {
    return JSON.stringify(groups.map(g => [g.id, g.items.map(i => [i.address, i.age])]));
  }

  /** @param {ProcessItem} item */
  open(item) {
    if (item.pane) run("pane.focus", { terminal: item.address });
    else run("terminal.peek", { terminal: item.address });
  }

  /**
   * @param {ProcessItem} item
   * @param {ProcessGroup} group
   */
  tooltip(item, group) {
    return [item.command, [group.name, item.tab].filter(Boolean).join(" · "), item.branch, item.cwd, item.machine]
      .filter(Boolean).join("\n");
  }

  /**
   * @param {Theme} t
   * @param {ProcessItem} item
   * @param {ProcessGroup} group
   */
  row(t, item, group) {
    const over = this.hovered === item.address;
    return h_flex().id(`process-${item.address}`).h(30).px(8).gap(7).rounded(7).flex_none().items_center()
      .when(item.focused, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
      .tooltip(this.tooltip(item, group))
      .on_hover((on, cx) => {
        if (on) this.hovered = item.address;
        else if (this.hovered === item.address) this.hovered = null;
        cx.notify();
      })
      .on_click(() => this.open(item))
      .child(programIcon(item.program, 15, t))
      .child(h_flex().flex_1().min_w(0).items_center().gap(5)
        .child(div().min_w(0).flex_shrink_1().truncate().text_color(t.foreground).child(item.command))
        .when(Boolean(item.tab), el => el.child(div().flex_none().max_w(96).truncate().text_color(t.dim).child(`· ${item.tab}`))))
      .when(Boolean(item.machine), el => el.child(div().flex_none().text_size(10).text_color(t.dim).child(item.machine ?? "")))
      .when(over, el => el.child(div().id(`stop-${item.address}`).p(2).rounded(4).flex_none().text_color(t.dim).cursor_pointer()
        .hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip("Stop (sends Ctrl-C)")
        .on_click((_e, cx) => { cx.stop_propagation(); run("terminal.send_key", { keys: "ctrl-c", terminal: item.address }); })
        .child(svg("mods/processes-pane/stop.svg").size(13))))
      .when(!over, el => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(item.age)));
  }

  /**
   * @param {Theme} t
   * @param {ProcessGroup} group
   */
  header(t, group) {
    const open = !this.folded.has(group.id);
    return h_flex().id(`process-space-${group.id}`).mt(4).h(26).px(8).gap(7).flex_none().items_center().rounded(7)
      .text_size(11.5).text_color(group.space?.active ? t.foreground : t.dim).hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click((_e, cx) => {
        if (open) this.folded.add(group.id); else this.folded.delete(group.id);
        cx.notify();
      })
      .child(div().font_medium().min_w(0).truncate().child(group.name))
      .when(!open, el => el.child(div().text_color(t.dim).child(String(group.items.length))))
      .child(div().flex_1())
      .when(!open, el => el.child(svg("mods/workspace-chrome/chevron-right.svg").size(13).text_color(t.dim)));
  }

  /**
   * @param {Theme} t
   * @param {ProcessGroup[]} groups
   */
  rail(t, groups) {
    return groups.flatMap(g => g.items.map(item => h_flex().flex_none().justify_center()
      .child(h_flex().id(`process-${item.address}`).w(36).h(26).rounded(6).flex_none().items_center().justify_center()
        .when(item.focused, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
        .tooltip(this.tooltip(item, g))
        .on_click(() => this.open(item)).child(programIcon(item.program, 15, t)))));
  }

  /** @override */
  render() {
    const t = colors();
    const groups = this.groups();
    this.shown = this.signature(groups);
    const narrow = this.width < RAIL;
    const count = groups.reduce((n, g) => n + g.items.length, 0);
    const rows = narrow ? this.rail(t, groups)
      : groups.flatMap(g => [this.header(t, g), ...(this.folded.has(g.id) ? [] : g.items.map(item => this.row(t, item, g)))]);
    return v_flex().id("processes").size_full().min_h(0).text_size(13)
      .on_size_change(({ width }, cx) => { if (width !== this.width) { this.width = width; cx.notify(); } })
      .when(!narrow, el => el.child(h_flex().h(30).mx(8).mt(6).px(8).flex_none().items_center().gap(6)
        .text_size(11.5).font_medium().text_color(t.dim)
        .child("Processes").when(count > 0, h => h.child(div().opacity(0.8).child(String(count))))))
      .when(!narrow && count === 0, el => el.child(div().px(16).text_size(12).line_height("18px").text_color(t.dim)
        .child("Servers and other long-running programs show up here.")))
      .child(v_flex().id("process-list").flex_1().min_h(0).px(narrow ? 0 : 8).overflow_y_scrollbar().mode("hover").children(rows));
  }
}
