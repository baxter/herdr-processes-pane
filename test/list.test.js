import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_IGNORE, age, asTerminal, commandLine, processGroups, processOf, trackSeen } from "../mods/processes-pane/list.js";

const ignore = new Set(DEFAULT_IGNORE);
const HOME = "/Users/me";

const program = (key, extra = {}) => ({ key, name: key, icon: null, tint: false, tile: null, color: null, shell: false, agent: false, ...extra });

const terminal = (address, argv, pid, extra = {}) => ({
  address, state: "live", labels: {}, cwd: `${HOME}/app`, report: null,
  program: program("program"),
  foreground: { argv, name: argv[0].split("/").pop(), pid, cwd: `${HOME}/app` },
  ...extra,
});

const tab = (id, index, name = String(index)) => ({ id, index, name, named: name !== String(index) });

test("shortens command lines", () => {
  assert.equal(commandLine(["/opt/homebrew/bin/node", `${HOME}/app/node_modules/.bin/vite`, "--port", "3036"], HOME), "vite --port 3036");
  assert.equal(commandLine(["ruby", "bin/rails", "server"], HOME), "bin/rails server");
  assert.equal(commandLine(["/usr/bin/python3.12", "-m", "http.server"], HOME), "python3.12 -m http.server");
  assert.equal(commandLine(["tail", "-f", `${HOME}/app/log/development.log`], HOME), "tail -f ~/app/log/development.log");
  assert.equal(commandLine(["echo", "two words"], HOME), 'echo "two words"');
  assert.equal(commandLine([], HOME), "");
});

test("counts servers but not shells, agents or ignored tools", () => {
  assert.ok(processOf(terminal("t1", ["bin/rails", "server"], 1), ignore));
  assert.equal(processOf(terminal("t2", ["/bin/zsh", "-l"], 2), ignore), null);
  assert.equal(processOf(terminal("t3", ["-zsh"], 3), ignore), null);
  assert.equal(processOf(terminal("t4", ["claude"], 4, { program: program("claude", { agent: true }) }), ignore), null);
  assert.equal(processOf(terminal("t5", ["nvim", "x.rb"], 5), ignore), null);
  assert.equal(processOf(terminal("t6", ["npm", "run", "dev"], 6, { state: "finished" }), ignore), null);
  assert.equal(processOf(terminal("t7", ["npm"], 7, { foreground: null }), ignore), null);
});

test("checks Herdr's terminal entries before using them", () => {
  assert.equal(asTerminal(null), null);
  assert.equal(asTerminal({ state: "live" }), null);
  const t = asTerminal({
    address: "t1", state: "live", cwd: 3, labels: { "herdr.space": "s1", bad: 1 },
    foreground: { argv: ["vite"], pid: 42 }, program: { key: "vite", name: "Vite", agent: "yes" }, extra: true,
  });
  assert.deepEqual(t, {
    address: "t1", state: "live", cwd: null, labels: { "herdr.space": "s1" }, report: null,
    foreground: { argv: ["vite"], pid: 42, name: "vite", cwd: null },
    program: program("vite", { name: "Vite" }),
  });
  assert.equal(asTerminal({ address: "t1", state: "live", foreground: { argv: [1], pid: 1 } })?.foreground, null);
  assert.equal(asTerminal({ address: "t1", state: "live", foreground: { argv: ["x"] } })?.foreground, null);
});

test("keeps first-seen times for the same process and drops ended ones", () => {
  const a = terminal("t1", ["vite"], 10), b = terminal("t2", ["rails"], 20), shell = terminal("t3", ["zsh"], 30);
  const first = trackSeen({}, [a], ignore, 1000);
  const second = trackSeen({ ...first, "t9:5": 1 }, [a, b, shell], ignore, 5000);
  assert.deepEqual(second, { "t1:10": 1000, "t2:20": 5000 });
});

test("formats ages", () => {
  assert.equal(age(30_000), "<1m");
  assert.equal(age(5 * 60_000), "5m");
  assert.equal(age(3 * 3_600_000), "3h");
  assert.equal(age(50 * 3_600_000), "2d");
});

test("groups by space in sidebar order, after min_seconds, with the tab to find it in", () => {
  const spaces = [
    { id: "s1", name: "payments-ui", active: true, tabs: [tab("tb1", 1), tab("tb2", 2, "server")] },
    { id: "s2", name: "meetcleo", active: false, tabs: [tab("tb3", 1)] },
  ];
  const panes = [
    { pane: "p1", terminal: "t1", tab: "tb2", branch: "feat/checkout", focused: false },
    { pane: "p3", terminal: "t3", tab: "tb3", branch: "main", focused: true },
  ];
  const terminals = [
    terminal("t3", ["ruby", "bin/rails", "s"], 3),
    terminal("t1", ["node", "node_modules/.bin/vite"], 1),
    terminal("t4", ["sleep", "999"], 4, { labels: { "herdr.space": "s2" } }), // no pane
    terminal("t5", ["make", "watch"], 5),                                     // too new
    terminal("t6", ["redis-server"], 6),                                      // no space at all
  ];
  const now = 100_000;
  const seen = { "t3:3": 0, "t1:1": 50_000, "t4:4": 1, "t5:5": now - 2000, "t6:6": 0 };
  const groups = processGroups({ terminals, panes, spaces, seen, now, home: HOME, ignore });

  assert.deepEqual(groups.map(g => g.name), ["payments-ui", "meetcleo", "No space"]);
  assert.deepEqual(groups[0].items.map(i => [i.command, i.tab, i.branch, i.pane]), [["vite", "server", "feat/checkout", "p1"]]);
  assert.deepEqual(groups[1].items.map(i => [i.command, i.tab, i.pane, i.focused]), [["bin/rails s", "Tab 1", "p3", true], ["sleep 999", null, null, false]]);
  assert.deepEqual(groups[2].items.map(i => i.command), ["redis-server"]);
});

test("min_seconds 0 shows a process at once", () => {
  const groups = processGroups({ terminals: [terminal("t1", ["vite"], 1)], panes: [], spaces: [], seen: { "t1:1": 10 }, now: 10, home: HOME, minSeconds: 0, ignore });
  assert.equal(groups[0].items.length, 1);
});

test("names a remote machine", () => {
  const [group] = processGroups({ terminals: [terminal("devbox/t1", ["vite"], 1)], panes: [], spaces: [], seen: { "devbox/t1:1": 0 }, now: 60_000, home: HOME, ignore });
  assert.equal(group.items[0].machine, "devbox");
});
