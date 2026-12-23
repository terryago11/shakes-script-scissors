import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import JSZip from "jszip";
import { importProjectFromJson } from "@/lib/project/projectIO";
import { reducer } from "@/lib/project/ProjectStore";
import { damagedProjectTitle, exportStoredProjects, listStoredProjectIds, loadProjectFromStorage, matchesStored, readStoredText, StoredCopy } from "@/lib/project/projectStorage";
import { PROJECT_VERSION } from "@/lib/project/upgradeProject";
import type { Cut, Project } from "@/types/project";
import { makeCut } from "./helpers";

type Action = Parameters<typeof reducer>[1];

/** How many characters the pretend browser storage holds */
let room = Infinity;

beforeEach(() => {
  room = Infinity;
  const items: Record<string, string> = {};
  const define = (value: unknown) => ({ value, enumerable: false });
  Object.defineProperties(items, {
    getItem: define((key: string) => items[key] ?? null),
    removeItem: define((key: string) => { delete items[key]; }),
    setItem: define((key: string, text: string) => {
      if (text.length > room) throw new Error("QuotaExceededError");
      items[key] = text;
    }),
  });
  Object.defineProperty(globalThis, "localStorage", { value: items, configurable: true });
});

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    version: PROJECT_VERSION, id: "p", playId: "Ham", playTitle: "Hamlet", actors: [], assignments: [],
    cuts: [makeCut({ id: "one", name: "Draft 1" })], activeCutId: "one", createdAt: "2026-01-01", updatedAt: "2026-01-01", ...overrides,
  };
}

const store = (project: Project) => localStorage.setItem(`sss_project_${project.id}`, JSON.stringify(project));
const stored = () => loadProjectFromStorage("p")!;

/** A browser tab with the project open: every edit first looks at storage and then saves, as ProjectProvider does. */
function openTab() {
  const copy = new StoredCopy();
  copy.open("p");
  let state = reducer({ project: null, activeCutId: null, undoStack: [], redoStack: [] }, { type: "LOAD", project: stored() });
  return {
    get cut(): Cut { return state.project!.cuts.find((c) => c.id === state.activeCutId)!; },
    get project(): Project { return state.project!; },
    get unsaved() { return copy.unsaved !== null; },
    edit(...actions: Action[]) {
      const newer = copy.takeChanges();
      if (newer) state = reducer(state, { type: "SYNC", project: newer });
      for (const action of actions) state = reducer(state, action);
      copy.save(state.project!);
    },
  };
}

const removal = (characterId: string): Action => ({ type: "TOGGLE_MARK_FOR_REMOVAL", characterId });

test("two tabs keep each other's edits", () => {
  store(makeProject());
  const script = openTab();
  const casting = openTab();
  casting.edit({ type: "ADD_ACTOR", name: "Alice" });
  script.edit(removal("Osric"));
  casting.edit({ type: "ADD_ACTOR", name: "Bob" });
  assert.deepEqual(stored().actors.map((a) => a.name), ["Alice", "Bob"]);
  assert.deepEqual(stored().cuts[0].markedForRemoval, ["Osric"]);
});

test("undo in one tab does not undo what another tab did to the draft", () => {
  store(makeProject());
  const here = openTab();
  const other = openTab();
  const rewrite = (stageId: string): Action => ({ type: "SET_SD_TEXT", stageId, text: "Storm." });
  here.edit(rewrite("d1"));
  other.edit({ type: "ADD_ACTOR", name: "Alice" });
  here.edit({ type: "UNDO" });
  assert.equal(stored().cuts[0].sdTextEdits, undefined, "another tab's casting leaves the undo history alone");
  here.edit(rewrite("d1"));
  other.edit(rewrite("d2"));
  here.edit({ type: "UNDO" });
  assert.deepEqual(stored().cuts[0].sdTextEdits, { d1: "Storm.", d2: "Storm." });
});

test("saving a note, a direction or an added speech as it was is no edit, and keeps Redo", () => {
  const sd = { id: "sd", afterUnitId: "a", text: "Enter Ann", characters: ["ann", "ben"], stageType: "entrance" as const };
  const said = { id: "new", afterUnitId: "a", characterId: "ann", lines: [{ id: "ins_new_0", text: "one" }, { id: "ins_new_1", text: "two" }] };
  store(makeProject({ cuts: [makeCut({ id: "one", insertedSDs: { sd }, insertions: { new: said } })] }));
  const tab = openTab();
  tab.edit({ type: "SET_SD_TEXT", stageId: "d1", text: "Storm." }, { type: "UNDO" });
  const before = tab.cut;
  tab.edit(
    { type: "UPDATE_INSERTED_SD", sd: { ...sd, characters: ["ben", "ann"] } },
    { type: "UPDATE_INSERTION", insertionId: "new", characterId: "ann", lines: said.lines.map((line) => ({ ...line })) },
    { type: "SET_SD_TEXT", stageId: "d1", text: " " },
    { type: "SET_DELIVERY_NOTE", speechId: "a", text: null },
  );
  assert.equal(tab.cut, before);
  tab.edit({ type: "REDO" });
  assert.deepEqual(tab.cut.sdTextEdits, { d1: "Storm." });

  tab.edit({ type: "UPDATE_INSERTED_SD", sd: { ...sd, characters: ["ben"] } }, { type: "UPDATE_INSERTION", insertionId: "new", characterId: "ben", lines: said.lines });
  assert.deepEqual([tab.cut.insertedSDs!.sd.characters, tab.cut.insertions!.new.characterId], [["ben"], "ben"]);
});

test("a tab stays on its own draft when another tab switches", () => {
  store(makeProject({ cuts: [makeCut({ id: "one" }), makeCut({ id: "two" })] }));
  const here = openTab();
  const other = openTab();
  other.edit({ type: "SET_ACTIVE_CUT", cutId: "two" });
  here.edit(removal("Osric"));
  assert.equal(here.cut.id, "one");
  assert.deepEqual(stored().cuts.map((c) => c.markedForRemoval), [["Osric"], undefined]);
});

test("edits that do not fit in storage are kept and reported, and saved once there is room", () => {
  store(makeProject());
  const tab = openTab();
  room = 0;
  tab.edit({ type: "ADD_ACTOR", name: "Alice" });
  assert.equal(tab.unsaved, true);
  assert.equal(stored().actors.length, 0);
  room = Infinity;
  tab.edit({ type: "ADD_ACTOR", name: "Bob" });
  assert.equal(tab.unsaved, false);
  assert.deepEqual(stored().actors.map((a) => a.name), ["Alice", "Bob"]);
});

test("unsaved edits neither overwrite another tab's version nor give way to it", () => {
  store(makeProject());
  const here = openTab();
  const other = openTab();
  room = 0;
  here.edit({ type: "ADD_ACTOR", name: "Alice" });
  room = Infinity;
  other.edit({ type: "ADD_ACTOR", name: "Bob" });
  here.edit({ type: "ADD_ACTOR", name: "Cara" });
  assert.equal(here.unsaved, true);
  assert.deepEqual(stored().actors.map((a) => a.name), ["Bob"]);
  assert.deepEqual(here.project.actors.map((a) => a.name), ["Alice", "Cara"]);
});

test("a project from version 1 with one speaker per reassigned speech opens from storage and from a file", () => {
  const old = makeProject({ cuts: [makeCut({ speechReassignments: { s1: "Horatio" as never, s2: ["Osric", "Hamlet"] } })] });
  store(old);
  const expected = { s1: ["Horatio"], s2: ["Osric", "Hamlet"] };
  assert.deepEqual(stored().cuts[0].speechReassignments, expected);
  assert.deepEqual(importProjectFromJson(JSON.stringify(old)).cuts[0].speechReassignments, expected);
});

test("damaged stored data is told apart from a missing project", () => {
  const good = JSON.stringify(makeProject());
  const damaged = [
    good.slice(0, -20), "null", good.replace('"cutMap":{}', '"cutMap":null'), good.replace('"updatedAt":"2026-01-01"', '"updatedAt":5'),
    ...[null, "x", { unitId: "s1", ops: null }].map((edit) => JSON.stringify(makeProject({ cuts: [makeCut({ speechEdits: { s1: edit as never } })] }))),
  ];
  for (const text of damaged) {
    localStorage.setItem("sss_project_p", text);
    assert.equal(loadProjectFromStorage("p"), null, text);
    assert.equal(readStoredText("p"), text, "it is still there to download");
    assert.equal(damagedProjectTitle("p"), damaged.indexOf(text) < 2 ? "Damaged project" : "Hamlet (damaged)");
  }
  assert.equal(readStoredText("other"), null);
  assert.deepEqual(listStoredProjectIds(), ["p"]);
});

test("backups have the edits that did not fit in storage, and damaged projects as they are stored", async () => {
  const saved: Array<{ name: string; blob: Blob }> = [];
  const link = { href: "", download: "", click: () => saved.push({ name: link.download, blob: blobs.at(-1)! }) };
  const blobs: Blob[] = [];
  Object.defineProperty(globalThis, "document", { value: { createElement: () => link }, configurable: true });
  const { createObjectURL } = URL;
  URL.createObjectURL = (blob) => { blobs.push(blob as Blob); return "blob:"; };
  try {
    store(makeProject());
    localStorage.setItem("sss_project_bad", "{");
    const unsaved = makeProject({ name: "Tour", actors: [{ id: "d", name: "Dan", color: "#3b82f6" }] });
    await exportStoredProjects(["p"], unsaved);
    assert.deepEqual(importProjectFromJson(await saved[0].blob.text()), unsaved);
    await exportStoredProjects(["p"]);
    assert.deepEqual(importProjectFromJson(await saved[1].blob.text()), makeProject());
    await exportStoredProjects(["p", "bad"], unsaved);
    const files = Object.values((await JSZip.loadAsync(await saved[2].blob.arrayBuffer())).files);
    assert.deepEqual(files.map((file) => file.name.replace(/\+.*\.sss/, ".sss")), ["1-Tour.sss.json", "2-damaged-project-bad.txt"]);
    assert.match(await files[0].async("text"), /Dan/);
    assert.equal(await files[1].async("text"), "{");
    const zipAsText = await saved[2].blob.text();
    assert.throws(() => importProjectFromJson(zipAsText), /ZIP file\. Unzip it/);
    assert.throws(() => importProjectFromJson("PK, not a project"), /not a project file/);
  } finally {
    URL.createObjectURL = createObjectURL;
    Reflect.deleteProperty(globalThis, "document");
  }
});

test("a file is the same as the stored project only when its contents are", () => {
  store(makeProject({ updatedAt: "2026-02-02" }));
  assert.equal(matchesStored(makeProject()), true);
  assert.equal(matchesStored(makeProject({ actors: [{ id: "a", name: "Alice", color: "#3b82f6" }] })), false);
});

test("a file of an older version is recognised when it is opened again", () => {
  const saved = [
    {}, { cutMap: { "ftln-1496:sd": "cut" as const } }, { characterAliases: { "#King_LLL": "Navarre" }, speechReassignments: { "sp-1496": ["#Boyet_LLL"] } },
  ];
  for (const playId of ["Ham", "LLL"]) for (const version of [1, 2, 3]) for (const cut of saved) {
    const text = JSON.stringify(makeProject({ version, playId, cuts: [makeCut(cut)] }));
    store(importProjectFromJson(text));
    assert.equal(matchesStored(importProjectFromJson(text)), true, `${playId}, version ${version}, ${JSON.stringify(cut)}`);
  }
});

test("a file with damaged word edits is refused, and says where", () => {
  for (const edit of [null, "x", { unitId: "s1", ops: null }, { unitId: "s1", ops: [{ type: "cut", lineId: "l1" }] }]) {
    const file = makeProject({ cuts: [makeCut({ speechEdits: { s1: edit as never } })] });
    assert.throws(() => importProjectFromJson(JSON.stringify(file)), /damaged.*speechEdits › s1/);
  }
  const good = { s1: { unitId: "s1", ops: [{ type: "cut" as const, lineId: "l1", start: 0, end: 4 }, { type: "insert" as const, lineId: "l1", offset: 0, text: "So" }] } };
  assert.deepEqual(importProjectFromJson(JSON.stringify(makeProject({ cuts: [makeCut({ speechEdits: good })] }))).cuts[0].speechEdits, good);
});

test("a project whose current draft is gone opens on its first draft", () => {
  store(makeProject({ activeCutId: "gone" }));
  assert.equal(openTab().cut.id, "one");
});

test("a cloned draft has everything the original has", () => {
  const original: Cut = makeCut({ id: "one", markedForRemoval: ["Osric"], characterAliases: { Hamlet: "Prince" }, pauses: { "after:x": { name: "Interval", minutes: 20 } } });
  store(makeProject({ cuts: [original] }));
  const tab = openTab();
  tab.edit({ type: "ADD_CUT", name: "Copy", cloneFromId: "one" });
  assert.deepEqual({ ...tab.cut, id: original.id, name: original.name, createdAt: original.createdAt }, original);
  tab.edit(removal("Francisco"));
  assert.deepEqual(stored().cuts[0].markedForRemoval, ["Osric"], "editing the clone leaves the original alone");
});

test("undo keeps a draft's new name", () => {
  store(makeProject());
  const tab = openTab();
  tab.edit(removal("Osric"), { type: "RENAME_CUT", cutId: "one", name: "Matinee" }, { type: "UNDO" });
  assert.equal(tab.cut.name, "Matinee");
  tab.edit({ type: "REDO" });
  assert.equal(tab.cut.name, "Matinee");
  assert.deepEqual(tab.cut.markedForRemoval, ["Osric"]);
});

test("clearing the project name brings the play's title back, and a minimum of 0 is kept", () => {
  store(makeProject({ name: "Winter Tour" }));
  const tab = openTab();
  tab.edit({ type: "UPDATE_SETTINGS", name: "", settings: { wordsPerMinute: 150, minActorStageTimeMinutes: 0 } });
  assert.equal(stored().name, undefined);
  assert.equal(stored().settings?.minActorStageTimeMinutes, 0);
});

test("a stored project from an older version is brought up to date when it is opened", () => {
  store(makeProject({ version: 1, playId: "TN", cuts: [makeCut({ id: "one", lineCutMap: { "ftln-2508": "cut" } })] }));
  assert.deepEqual(stored().cuts[0].lineCutMap, { "ftln-2508": "cut", "ftln-2509": "cut" });
  assert.equal(stored().version, PROJECT_VERSION);
});
