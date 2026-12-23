import assert from "node:assert/strict";
import test from "node:test";
import { expandStageNotes } from "@/lib/cuts/expandUtils";
import { fetchPlayXml } from "@/lib/folger/FolgerClient";
import { characterIdToName, correctSource } from "@/lib/folger/TeiParser";
import { resolveCharacterName } from "@/lib/project/projectUtils";
import { allSpeeches, allUnits, loadPlay, PLAYS, skipWithoutTexts } from "./helpers";

const opts = { skip: skipWithoutTexts };

/** Remove an element and everything in it, allowing for nesting. */
function dropElement(xml: string, tag: string): string {
  let out = "";
  let depth = 0;
  for (const [token] of xml.matchAll(/<[^>]*>|[^<]+/g)) {
    if (token.startsWith(`</${tag}>`)) depth--;
    else if (new RegExp(`^<${tag}\\b`).test(token)) depth += token.endsWith("/>") ? 0 : 1;
    else if (depth === 0) out += token;
  }
  return out;
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };

/** The spoken characters of an <sp>, read straight from the XML without using the parser. */
function spokenCharacters(spBody: string): string {
  let body = spBody.replace(/<gap\b[^>]*\/>/g, "[…]")
    .replace(/(<stage\b[^>]*>\s*\([^()<]*)<\/stage>\)/g, "$1)</stage>"); // a bracket that belongs to the direction
  // Headings such as "Song." or "Apemantus' grace." label the text; nobody speaks them
  for (const tag of ["speaker", "stage", "head"]) body = dropElement(body, tag);
  return body.replace(/<[^>]*>/g, "").replace(/&\w+;/g, (e) => ENTITIES[e] ?? e).replace(/\s+/g, "");
}

test("every spoken word in every play reaches the parsed script", opts, async () => {
  const problems: string[] = [];
  let checked = 0;
  for (const { id } of PLAYS) {
    const xml = correctSource(await fetchPlayXml(id), id).replace(/<!--[\s\S]*?-->/g, "");
    const parsed = new Map<string, string>();
    for (const speech of allSpeeches(await loadPlay(id))) {
      const spId = speech.id.replace(/-p\d+$/, "");
      const text = speech.lines.map((l) => (l.stageNotePre ?? "") + l.text).join("");
      parsed.set(spId, (parsed.get(spId) ?? "") + text.replace(/\s+/g, ""));
    }
    for (const [, attrs, body] of xml.matchAll(/<sp\b([^>]*)>([\s\S]*?)<\/sp>/g)) {
      const spId = /xml:id="([^"]+)"/.exec(attrs)?.[1];
      if (!spId) continue;
      checked++;
      const expected = spokenCharacters(body);
      // AWW sp-1243 is only an editorial <gap/>: there is nothing to say
      if (expected === "[…]") continue;
      if (parsed.get(spId) !== expected) problems.push(`${id} ${spId}: expected "${expected.slice(0, 60)}", got "${parsed.get(spId)?.slice(0, 60)}"`);
    }
  }
  assert.ok(checked > 31_000, `only ${checked} speeches checked`);
  assert.deepEqual(problems, []);
});

test("every entrance and exit in the texts moves the same characters in the script", opts, async () => {
  for (const { id } of PLAYS) {
    const expected: string[] = [];
    for (const [tag] of correctSource(await fetchPlayXml(id), id).replace(/<!--[\s\S]*?-->/g, "").matchAll(/<stage\b[^>]*>/g)) {
      // "( Knocking. Bardolph exits.)" in 2 Henry IV is read as one direction. He is back a line later.
      if (id === "2H4" && tag.includes('"stg-1477')) continue;
      const type = /\btype="(entrance|exit)"/.exec(tag)?.[1];
      const who = /\bwho="([^"]*)"/.exec(tag)?.[1].split(/\s+/) ?? [];
      if (type) expected.push(`${type} ${[...new Set(who)].filter(Boolean).join(" ")}`);
    }
    const moves = expandStageNotes(allUnits(await loadPlay(id)))
      .flatMap((u) => (u.type === "stage" && /^(entrance|exit)$/.test(u.stageType ?? "") ? [`${u.stageType} ${u.characters.join(" ")}`] : []));
    assert.deepEqual(moves, expected, id);
  }
});

test("a direction inside a speech is printed after the words it follows", opts, async () => {
  const script = async (id: string) => expandStageNotes(allUnits(await loadPlay(id)))
    .map((u) => (u.type === "stage" ? `[${u.text}]` : u.lines.map((l) => l.text).join(" "))).join(" ");
  const dream = await script("MND");
  assert.match(dream, /Where heart doth hop\. \[Pyramus stabs himself\.\] Thus die I/);
  assert.match(dream, /Moon, take thy flight! \[Moonshine exits\.\] Now die/);
  assert.match(dream, /Gentle lover, remedy\. \[Robin applies the nectar to Lysander’s eyes\.\] When thou wak’st/);
  assert.match(await script("Ado"), /Have patience and endure\. \[All but Beatrice and Benedick exit\.\] Lady Beatrice/);
  const labors = await script("LLL");
  assert.match(labors, /You gave me this\. \[She shows a token\.\] But take it/);
  assert.match(labors, /did she wear\. \[She points to Rosaline\.\] And Lord Berowne/);
});

test("a direction has both its brackets, and a space before them", opts, async () => {
  for (const { id } of PLAYS) {
    for (const unit of expandStageNotes(allUnits(await loadPlay(id)))) {
      if (unit.type === "speech") assert.doesNotMatch(unit.lines.map((l) => l.text).join("\n"), /^\)|\($/m, `${id} ${unit.id}`);
      else assert.doesNotMatch(unit.text, /^\([^)]*$|[^\s([]\(/, `${id} ${unit.id}`);
    }
  }
});

test("letters read aloud keep one line per printed line", opts, async () => {
  const mac = allSpeeches(await loadPlay("Mac")).find((s) => s.id === "sp-0332-p0"); // a mid-speech SD splits it
  assert.equal(mac?.lines[0].text, "They met me in the");
  assert.equal(mac?.lines[1].text, "day of success, and I have learned by the perfect’st");
  assert.equal(mac?.lines[14].text, "Glamis thou art, and Cawdor, and shalt be");

  const lear = allSpeeches(await loadPlay("Lr")).find((s) => s.id === "sp-0404");
  assert.equal(lear?.lines[0].text, "This policy and reverence of age");
  assert.equal(lear?.lines[1].text, "makes the world bitter to the best of our times, keeps");
});

test("King Lear 4.4 is present without renumbering the stage directions after it", opts, async () => {
  const lear = await loadPlay("Lr");
  const act4 = lear.acts.find((a) => a.number === 4)!;
  assert.deepEqual(act4.scenes.map((s) => s.number), [1, 2, 3, 4, 5, 6, 7]);
  assert.match(JSON.stringify(act4.scenes[3].units), /he was met even now/);
  // Saved cuts refer to SDs by position, so recovered SDs must use their own numbering
  const recovered = act4.scenes[3].units.filter((u) => u.type === "stage").map((u) => u.id);
  assert.deepEqual(recovered, ["Lr-a4-s4-stg-0", "sp-2656-emb-stg-0", "Lr-a4-s4-stg-1", "Lr-a4-s4-stg-2"]);
  const numbered = allUnits(lear).map((u) => /^Lr-stg-(\d+)$/.exec(u.id)?.[1]).filter(Boolean).map(Number);
  assert.deepEqual(numbered, numbered.map((_, i) => i));
});

test("the prologue of The Two Noble Kinsmen is a prologue, under the id saved projects know", opts, async () => {
  const prologue = (await loadPlay("TNK")).acts[0];
  assert.equal(prologue.divType, "prologue");
  assert.equal(prologue.number, 0);
  assert.deepEqual([prologue.id, prologue.scenes[0].id], ["TNK-aNaN", "TNK-aNaN-s1"]);
});

test("The Two Noble Kinsmen has its Epilogue, its asides and all its lines", opts, async () => {
  const play = await loadPlay("TNK");
  const epilogue = play.acts.at(-1)!.scenes.at(-1)!;
  assert.deepEqual([play.acts.at(-1)!.number, epilogue.id, epilogue.sceneType], [5, "TNK-a5-epilogue", "epilogue"]);
  const [enter, speech, exit] = epilogue.units;
  assert.ok(enter.type === "stage" && speech.type === "speech" && exit.type === "stage");
  assert.deepEqual([enter.stageType, speech.characterId, speech.lines.length, exit.stageType], ["entrance", "#Epilogue_TNK", 18, "exit"]);
  assert.match(speech.lines[0].text, /^I would now ask you how you like the play/);

  const speeches = allSpeeches(play);
  const lines = speeches.flatMap((s) => s.lines);
  assert.match(lines.find((l) => l.id === "ftln-1681")!.text, /^The George Alow came from the south/);
  assert.match(lines.find((l) => l.id === "ftln-1785")!.text, /^May the stag thou hunt’st stand long/);
  // Where a direction inside a speech lets someone come or go, they do
  const artesius = lines.find((l) => l.id === "ftln-0284")!;
  assert.deepEqual([artesius.stageNoteType, artesius.stageNoteCharacters], ["exit", ["#Artesius_TNK"]]);
  assert.equal(speeches.find((s) => s.id === "sp-0836")!.deliveryNote, "[to Palamon]");
  // "To X." stands before the words that are said to X
  assert.match(lines.find((l) => l.id === "ftln-2561")!.stageNote!, /To Pirithous/);
  // A dash has a space after it, as in the other plays, so that a speech can be divided there
  assert.match(lines.find((l) => l.id === "ftln-0297")!.text, /abatement\.— Once more/);
  // Headings of the printed page are not part of a line, and one verse line is one line
  assert.doesNotMatch(JSON.stringify(lines), /ACT \d|SC\. \d/);
  assert.equal(lines.find((l) => l.id === "ftln-2983")!.text, "O, sir, you would fain be nibbling.");
});

test("wrong words of the source are corrected", opts, async () => {
  const lineOf = async (playId: string, lineId: string) => (
    allSpeeches(await loadPlay(playId)).flatMap((s) => s.lines).find((l) => l.id === lineId)!.text
  );
  assert.equal(await lineOf("Rom", "ftln-2007"), "How well my comfort is revived by this!"); // "vvz"
  assert.match(await lineOf("Rom", "ftln-2008"), /^Go hence, good night/); // "av"
  assert.equal(await lineOf("Jn", "ftln-0984"), "Let kings assemble, for my grief ’s so great"); // "’s ’s"
  assert.equal(await lineOf("Ham", "ftln-2098"), "And thou shalt live in this fair world behind,"); // "shall"
  assert.match(await lineOf("Ant", "ftln-1066"), / thou speak’st\.$/);
  // The corrections change nothing where the source is right
  const right = '<l xml:id="ftln-2007" n="3.3.175">How well my comfort is revived by this! </l>';
  assert.equal(correctSource(right, "Rom"), right);
});

test("a direction inside a speech names the people it is about, and moves only those who come or go", opts, async () => {
  const noteOf = async (playId: string, lineId: string) => allSpeeches(await loadPlay(playId)).flatMap((s) => s.lines).find((l) => l.id === lineId)!;
  const spit = await noteOf("R3", "ftln-0323");
  assert.deepEqual([spit.stageNoteType, spit.stageNoteCharacters], [undefined, ["#LadyAnne_R3", "#RichardIII_R3"]]);
  const rise = await noteOf("TNK", "ftln-0273"); // "Hippolyta and Emilia rise."
  assert.deepEqual([rise.stageNoteType, rise.stageNoteCharacters], [undefined, ["#Hippolyta_TNK", "#Emilia_TNK"]]);
});

test("what is sung is marked as sung, and rhymes that are spoken are not", opts, async () => {
  /** "all", "none" or the words of the sung lines */
  const sung = async (playId: string, unitId: string) => {
    const { lines } = allSpeeches(await loadPlay(playId)).find((s) => s.id === unitId)!;
    const marked = lines.filter((l) => l.isSong);
    if (marked.length === 0) return "none";
    return marked.length === lines.length ? "all" : marked.map((l) => l.text).join(" ");
  };
  for (const [playId, unitId] of [
    ["AYL", "sp-2601"], // "It was a lover and his lass", refrains included
    ["TN", "sp-2615"], // "When that I was and a little tiny boy"
    ["Ham", "sp-2927"], // "How should I your true love know"
    ["LLL", "sp-2883"], // "When icicles hang by the wall", sung after Spring's half of the song
    ["MND", "sp-0649"], // "You spotted snakes"
    ["Cym", "sp-2576"], // the dirge, which two brothers take in turns
    ["Tmp", "sp-1788"], // "Honor, riches, marriage-blessing"
    ["Ant", "sp-1469"], // the burden of "Come, thou monarch of the vine"
    ["TNK", "sp-0034"], // "Roses, their sharp spines being gone"
  ]) assert.equal(await sung(playId, unitId), "all", `${playId} ${unitId}`);
  for (const [playId, unitId] of [
    ["MND", "sp-2119"], // Thisbe's death
    ["Ant", "sp-1471"], // Caesar takes his leave after a song in which he joined
    ["AYL", "sp-0923"], // Jaques offers a verse of his own after the song
  ]) assert.equal(await sung(playId, unitId), "none", `${playId} ${unitId}`);
  assert.match(await sung("Tmp", "sp-1104-p0"), /Here shall I die ashore—$/); // not "This is a very scurvy tune"
  assert.doesNotMatch(await sung("Oth", "sp-3021"), /Lay by these|Prithee hie thee/);
  assert.equal(await sung("TNK", "sp-2310"), "May you never more enjoy the light, etc."); // not "Is not this a fine song?"
});

test("characters without a name in the cast list get a readable one", opts, async () => {
  const names = (ids: string[]) => ids.map((id) => characterIdToName(id, []));
  assert.deepEqual(names(["#LadyMortimer_1H4", "#MayorOfCoventry_3H6", "#HenryVI_1H6"]), ["Lady Mortimer", "Mayor of Coventry", "Henry VI"]);
  assert.deepEqual(names(["#SPIRITS.Juno_Tmp", "#PLAYERS.King_Ham", "#Marina.Infant_Per"]), ["Juno", "Player King", "Infant Marina"]);
  assert.deepEqual(names(["#LORDS.FREDERICK_AYL", "#FOLLOWERS.LAERTES_Ham", "#SENATORS.VOLSCIAN_Cor", "#ATTENDANTS.GUARDS_Ham"]),
    ["Frederick's Lords", "Laertes' Followers", "Volscian Senators", "Attendant Guards"]);
  assert.deepEqual(names(["#WITCHES.1_Mac", "#CITIZENS.ROMAN.2_Cor", "#SERVANTS.BAPTISTA.0.1_Shr", "#GENTLEMEN.X_H8"]),
    ["First Witch", "Second Roman Citizen", "Baptista's First Servant", "A Gentleman"]);
  assert.deepEqual(names(["#SERVANTS.X.1_Mac"]), ["First Servant"]);

  for (const { id } of PLAYS) {
    const play = await loadPlay(id);
    const inDirections = allUnits(play).flatMap((u) => (u.type === "stage" ? u.characters : []));
    const nameOf = new Map([...play.castList.map((c) => c.id), ...inDirections].map((charId) => (
      [charId, resolveCharacterName(charId, undefined, play.castList)]
    )));
    for (const [charId, name] of nameOf) {
      // Neither ids ("Attendants_1h4", "Queens.1") nor "Frederick' Lord" nor "First Servant X"
      assert.doesNotMatch(name.replace(/ \(2\)$/, ""), /[_\d]|[^s]' | X$/, id);
      if (charId.includes(".X.")) assert.equal([...nameOf.values()].filter((other) => other === name).length, 1, `${id} ${name}`);
    }
  }
});

test("a direction in several parts keeps the words between them", opts, async () => {
  const texts = (await loadPlay("3H6")).acts.flatMap((a) => a.scenes).flatMap((s) => s.units).map((u) => (u.type === "stage" ? u.text : ""));
  const at = texts.findIndex((t) => t.startsWith("Warwick and the rest cry all"));
  assert.match(texts[at], /and set upon the guard,$/);
  assert.match(texts[at + 1], /^who fly/);
});

test("ids are unique within each play", opts, async () => {
  for (const { id } of PLAYS) {
    const unitIds = allUnits(await loadPlay(id)).map((u) => u.id);
    assert.equal(new Set(unitIds).size, unitIds.length, `duplicate unit id in ${id}`);
    const lineIds = allSpeeches(await loadPlay(id)).flatMap((s) => s.lines.map((l) => l.id));
    assert.equal(new Set(lineIds).size, lineIds.length, `duplicate line id in ${id}`);
  }
});

test("words are not glued together or spread over lines", opts, async () => {
  for (const { id } of PLAYS) {
    for (const unit of allUnits(await loadPlay(id))) {
      const texts = unit.type === "speech" ? unit.lines.flatMap((l) => [l.text, l.stageNote ?? ""]) : [unit.text];
      for (const text of texts) {
        assert.doesNotMatch(text, /[\n\r]|\s{2}/, `${id} ${unit.id}`);
        assert.doesNotMatch(text, /[a-z][.!?](Enter|Exit|They|He|She)\b/, `${id} ${unit.id}`);
      }
    }
  }
});

test("nobody is listed twice as the speaker of one speech", opts, async () => {
  // The source names Montgomery twice for "Long live Edward the Fourth!"
  for (const { id } of PLAYS) {
    for (const unit of allUnits(await loadPlay(id))) {
      if (unit.type === "speech" && unit.characterIds) assert.equal(new Set(unit.characterIds).size, unit.characterIds.length, unit.id);
    }
  }
});
