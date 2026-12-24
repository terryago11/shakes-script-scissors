import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import { POST as castingSheet } from "@/app/api/export/casting-grid-pdf/route";
import { POST as cueScripts } from "@/app/api/export/cue-scripts-zip/route";
import { POST as lineBuddies } from "@/app/api/export/line-buddy-zip/route";
import { POST as wordScript } from "@/app/api/export/script-docx/route";
import { exportLineBuddy } from "@/lib/cuts/LineBuddyExporter";
import { castingSheetCharacters } from "@/lib/export/castingGridPdf";
import { renderCueScriptPdf } from "@/lib/export/cueScriptPdf";
import { renderScriptDocx } from "@/lib/export/renderScriptDocx";
import { actorFileNames, sanitizeName } from "@/lib/export/fileNames";
import type { Cut } from "@/types/project";
import type { CueScript } from "@/types/cut";
import { makeCut, makeDirection, makePlay, makeSpeech, skipWithoutTexts } from "./helpers";

const post = (body: unknown) => new Request("http://test/", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
const cast = (...names: string[]) => names.map((name, i) => ({ id: `a${i}`, name, color: "#3b82f6" }));
const cueScript = (over: Partial<CueScript> = {}): CueScript =>
  ({ actorId: "a", actorName: "Ann", playTitle: "Play", cutName: "Cut", characterNames: [], entries: [], ...over });
const inScene = { sceneId: "1.1", sceneTitle: "Scene 1", actTitle: "Act 1" };

test("every actor gets a file of their own in a ZIP", () => {
  const names = ["Dana Lee", "dana lee", "Dana Lee 2", "נעמי כהן", "李小龙", "José Núñez", "***", "?"];
  assert.deepEqual(actorFileNames(cast(...names), ".pdf"), [
    "Dana_Lee.pdf", "dana_lee_2.pdf", "Dana_Lee_2_2.pdf", "נעמי_כהן.pdf", "李小龙.pdf", "José_Núñez.pdf", "untitled.pdf", "untitled_2.pdf",
  ]);
  assert.equal(sanitizeName("../../etc/<b>"), "etc_b");
});

test("both ZIP downloads hold one file per actor", { skip: skipWithoutTexts }, async () => {
  for (const [route, suffix] of [[cueScripts, "cue_script.pdf"], [lineBuddies, "line_buddy.html"]] as const) {
    const res = await route(post({ playId: "Mac", cut: makeCut(), actors: cast("Sam", "Sam", "דנה", "נעם"), assignments: [] }));
    assert.equal(res.status, 200);
    const zip = await JSZip.loadAsync(await res.arrayBuffer());
    assert.deepEqual(Object.keys(zip.files), [`Sam_${suffix}`, `Sam_2_${suffix}`, `דנה_${suffix}`, `נעם_${suffix}`]);
  }
});

test("a request that is not an export request is answered with 400", async () => {
  const good = { playId: "Mac", cut: makeCut(), actors: [], assignments: [], characterLinks: [], viewMode: "clean" };
  const bad = ["not json", "null", "[]", {}, { ...good, playId: "Nope" }, { ...good, playId: 5 }, { ...good, cut: { id: 1 } }];
  for (const route of [castingSheet, cueScripts, lineBuddies, wordScript]) {
    for (const body of bad) assert.equal((await route(post(body))).status, 400, JSON.stringify(body));
  }
  for (const route of [castingSheet, cueScripts, lineBuddies]) {
    assert.equal((await route(post({ ...good, actors: "everyone" }))).status, 400);
  }
  assert.equal((await wordScript(post({ ...good, viewMode: "diff" }))).status, 400);
});

test("a PDF has a font for every letter, or says which it lacks", async () => {
  const render = async (text: string) => {
    const missing = new Set<string>();
    const pdf = await renderCueScriptPdf(cueScript({ entries: [{ type: "lines", text, ...inScene }] }), missing);
    return { usesWiderFont: pdf.includes("DejaVuSans"), missing: [...missing].join("") };
  };
  assert.deepEqual(await render("José says café — “quoted”"), { usesWiderFont: false, missing: "" });
  assert.deepEqual(await render("Łukasz Dvořák"), { usesWiderFont: true, missing: "" });
  assert.deepEqual(await render("שלום (עולם) مرحبا"), { usesWiderFont: true, missing: "" });
  assert.deepEqual(await render("李 speaks"), { usesWiderFont: true, missing: "李" });
});

test("the casting sheet lists the roles this cut needs", () => {
  const play = makePlay([[[
    makeDirection("d1", "entrance", ["Lead", "Silenced", "Gone", "Given", "Flagged"]),
    makeSpeech("s1", "Lead", 5), makeSpeech("s2", "Silenced", 5), makeSpeech("s3", "Gone", 5), makeSpeech("s4", "Flagged", 5),
    makeSpeech("s5", "Given", 5), makeSpeech("s6", ["Lead", "Chorus"], 5), makeSpeech("s7", "Lead", 5),
    makeDirection("d2", "entrance", ["Extra"]), makeSpeech("s8", "Lead", 5),
  ]]]);
  const cut = makeCut({
    cutMap: { s2: "cut", s3: "cut", s5: "cut" },
    speechReassignments: { s7: ["Given"] },
    stageDirectionEdits: { d1: ["Lead", "Silenced", "Flagged"] },
    markedForRemoval: ["Flagged"],
  });
  // Silenced still enters, Given has another role's speech, and Chorus only speaks with others
  const characters = castingSheetCharacters(play, cut, [["Flagged", "Lead"], ["Given", "Lead"], ["Gone", "Lead"]]);
  assert.deepEqual(characters.map((c) => [c.name, c.lines]), [["Lead", 3], ["Silenced", 0], ["Given", 1], ["Chorus", 1]]);
  assert.deepEqual(characters[0].mustDouble, ["Given"]);
});

test("the casting sheet keeps a role whose lines are cut but who still comes and goes", () => {
  const play = makePlay([[[makeSpeech("s1", "Lead", 5), makeDirection("d1", "exit", ["Fleance"]), makeSpeech("s2", "Fleance", 5)]]]);
  const listed = (cutMap: Cut["cutMap"]) => castingSheetCharacters(play, makeCut({ cutMap }), []).map((c) => c.name);
  assert.deepEqual(listed({ s2: "cut" }), ["Lead", "Fleance"]);
  assert.deepEqual(listed({ s2: "cut", d1: "cut" }), ["Lead"]);
});

test("the Word file strikes a name only when the character is gone, and a clean one leaves it out", async () => {
  const play = makePlay([[[
    makeSpeech("s1", "Lead", 5), makeDirection("d1", "entrance", ["Osric", "Lords"]), makeSpeech("s2", "Osric", 5), makeSpeech("s3", "Ghost", 5),
  ]]]);
  const characters = async (cutMap: Cut["cutMap"], viewMode: "standard" | "clean" = "standard") => {
    const zip = await JSZip.loadAsync(await renderScriptDocx(play, makeCut({ cutMap }), viewMode));
    const xml = await zip.file("word/document.xml")!.async("string");
    const list = xml.slice(xml.indexOf(">Characters<"), xml.indexOf("<w:pBdr>", xml.indexOf(">Characters<")));
    return [...list.matchAll(/<w:r>((?:(?!<\/w:r>).)*?)<w:t[^>]*>(.*?)<\/w:t>/g)].map(([, look, name]) => (look.includes("<w:strike/>") ? `-${name}` : name));
  };
  assert.deepEqual(await characters({}), ["Lead", "Osric", "Lords", "Ghost"]);
  assert.deepEqual(await characters({ s2: "cut", s3: "cut" }), ["Lead", "Osric", "Lords", "-Ghost"]); // Osric still enters
  assert.deepEqual(await characters({ s2: "cut", s3: "cut", d1: "cut" }), ["Lead", "-Osric", "-Lords", "-Ghost"]);
  assert.deepEqual(await characters({ s2: "cut", s3: "cut", d1: "cut" }, "clean"), ["Lead"]);
});

test("the casting sheet of a small company fits on a few pages", { skip: skipWithoutTexts }, async () => {
  const res = await castingSheet(post({ playId: "1H4", cut: makeCut(), actors: cast(..."ABCDEFGH"), characterLinks: [] }));
  assert.equal(Buffer.from(await res.arrayBuffer()).toString("latin1").match(/\/Type \/Page\n/g)?.length, 3);
});

test("Line Buddy shows names as they were typed", () => {
  const evil = '</script><img src=x onerror="alert(1)">';
  const html = exportLineBuddy(cueScript({ actorName: evil, cutName: evil, entries: [{ type: "lines", text: evil, characterName: evil, ...inScene, sceneTitle: evil }] }));
  assert.equal(html.match(/<\/script>/g)?.length, 1);
  assert.ok(!html.includes("<img"));
});

test("a partly sung speech shows which lines are sung", () => {
  const html = exportLineBuddy(cueScript({ entries: [{ type: "lines", text: "I will sing\nHey nonny", songLines: [false, true], ...inScene }] }));
  assert.match(html, /"lines":\[\{"text":"I will sing","isSong":false\},\{"text":"Hey nonny","isSong":true\}\]/);
});
