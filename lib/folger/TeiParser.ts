import { XMLParser } from "fast-xml-parser";
import type { Play, Act, Scene, ScriptUnit, Speech, StageDirection, Character, Line } from "@/types/play";
import { PREFACES } from "./prefaces";

type XmlNode = Record<string, unknown>;

/**
 * Parse DraCor TEI XML for a Shakespeare play into our domain model.
 *
 * DraCor TEI structure (key elements):
 *   <TEI>
 *     <teiHeader>
 *       <fileDesc><titleStmt><title>...</title>
 *       <publicationStmt><idno>MND</idno>
 *     <text><body>
 *       <castList>
 *         <castItem sameAs="#CharId">
 *           <role><name>...</name>
 *       <div type="act" n="1">
 *         <head>ACT 1</head>
 *         <div type="scene" n="1">
 *           <head>Scene 1</head>
 *           <stage xml:id="stg-..." who="#A #B">...</stage>
 *           <sp xml:id="sp-..." who="#CharId">
 *             <speaker>NAME</speaker>
 *             <l xml:id="ftln-..." n="1.1.1">line text</l>
 *             <p xml:id="p-..."><lb xml:id="ftln-..."/>prose text</p>
 */
/**
 * Speeches and directions of the source that name the wrong people, by play and xml:id. The text
 * itself contradicts each of them. "+" adds names, anything else replaces them.
 */
const CORRECTED_WHO: Record<string, Record<string, string>> = {
  // 3.1 and 4.2: the servants who speak have other ids than the servants who enter and leave
  "1H6": { "stg-1190.1": "+#SERVANTS.1_1H6 #SERVANTS.2_1H6 #SERVANTS.3_1H6", "stg-1257.1": "+#SERVANTS.1_1H6 #SERVANTS.2_1H6 #SERVANTS.3_1H6" },
  Ant: {
    "stg-2423.1": "+#SERVANTS_Ant", "stg-2469.1": "+#SERVANTS_Ant",
    "stg-2986.2": "+#LADIES_Ant", "stg-3091.1": "+#LADIES_Ant", // 4.15 "Cleopatra and her maids"
  },
  Cor: { "stg-1956.1a": "" }, // 3.1 "In this mutiny," moves nobody; the exit is in the next part
  Cym: { "stg-2889.1": "#Lucius_Cym #Iachimo_Cym #Imogen_Cym #SOLDIERS.ROMAN_Cym" }, // 5.2: the Britons have left
  Oth: { "sp-3468": "#Montano_Oth #Gratiano_Oth" }, // 5.2 "O heavens forfend!": not Cassio and Bianca
  Rom: { "stg-2311.1": "#Juliet_Rom" }, // 3.5 "She exits": the Nurse has left
  TNK: { "sp-3246": "#KNIGHTS.PALAMON.0.1_TNK #KNIGHTS.PALAMON.0.2_TNK #KNIGHTS.PALAMON.0.3_TNK" }, // 5.4 "All Knights"
};

/** Directions that bring people on or take them off, and that the source marks as other business */
const CORRECTED_TYPE: Record<string, Record<string, string>> = {
  Rom: { "stg-3040.1b": "entrance" }, // 5.3 "Enter Watchmen" "with Romeo’s man Balthasar"
  TNK: { "stg-3336.1": "exit" }, // 5.4 "Arcite’s body is carried out"
};

/** Lines and directions with a mistake in the words: what stands there, and what the Folger's own text has */
const CORRECTED_WORDS: Record<string, Record<string, [wrong: string, right: string]>> = {
  Ant: { "ftln-1066": ["speak’st ", "speak’st. "] },
  Cor: { "ftln-2022": ["'t", "’t"] },
  Ham: { "ftln-2098": ["shall", "shalt"] },
  JC: { "ftln-1134": ["harm's", "harm’s"] },
  Jn: { "ftln-0984": ["’s ’s", "’s"] },
  Oth: { "ftln-1517": ["'t", "’t"] },
  Rom: { "ftln-2007": ["vvz", "is"], "ftln-2008": ["av", "hence"] }, // "How well my comfort is revived by this!" "Go hence"
  Tro: { "ftln-0238": ["other's", "other’s"], "stg-0986.2": ["Helenas", "Helenus"] }, // 2.2 "Enter Priam, Hector, Troilus, Paris and Helenus"
};

/**
 * Who speaks where the Folger names nobody, by the id of the first line. The text beside it says so:
 *   AYL 4.2  "The rest shall bear this burden": everyone there but the Second Lord, who sang what comes before
 *   AYL 5.4  "Whiles a wedlock hymn we sing", says Hymen
 *   Ham 4.5  a voice within: Laertes sent his followers out earlier to keep the door
 *   Tmp 1.1  a confused noise within: the Mariners have just gone off, crying "All lost!"
 */
const UNNAMED_SPEAKERS: Record<string, Record<string, string>> = {
  AYL: { "ftln-2193": "#LORDS.SENIOR.0.1_AYL #LORDS.SENIOR_AYL #Jaques_AYL", "ftln-2778": "#Hymen_AYL" },
  Ham: { "ftln-3075": "#FOLLOWERS.LAERTES_Ham" },
  Tmp: { "ftln-0062": "#SAILORS_Tmp" },
};

export function correctSource(xml: string, playId: string): string {
  const setAttribute = (name: string, corrections: Record<string, string> = {}) => {
    for (const [id, value] of Object.entries(corrections)) {
      xml = xml.replace(new RegExp(`<[^>]* xml:id="${id}"[^>]*>`), (tag) => tag.replace(new RegExp(` ${name}="([^"]*)"`), (_, old) =>
        ` ${name}="${value.startsWith("+") ? `${old} ${value.slice(1)}` : value}"`));
    }
  };
  setAttribute("who", CORRECTED_WHO[playId]);
  setAttribute("type", CORRECTED_TYPE[playId]);
  for (const [id, [wrong, right]] of Object.entries(CORRECTED_WORDS[playId] ?? {})) {
    xml = xml.replace(new RegExp(`xml:id="${id}"[^>]*>[^<]*`), (line) => line.replace(wrong, right));
  }
  for (const [id, who] of Object.entries(UNNAMED_SPEAKERS[playId] ?? {})) {
    xml = xml.replace(new RegExp(`<sp>(?=(?:(?!</sp>)[^])*? xml:id="${id}")`), `<sp who="${who}">`);
  }
  return xml;
}

export function parseTei(xml: string, playId: string): Play {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    preserveOrder: true,
    textNodeName: "#text",
    // Keep whitespace: it is the only thing separating words across inline elements
    // ("age <lb/>makes", "Flourish. <stage>Enter"). collapseWhitespace() tidies the result.
    trimValues: false,
    parseAttributeValue: false,
    // Don't parse tag content as numbers
    parseTagValue: false,
  });

  const doc = parser.parse(correctSource(xml, playId));
  // doc is an array; find the TEI node, then get its children
  const teiNode = findFirst(doc, "TEI");
  if (!teiNode) throw new Error("No <TEI> root element found");
  const teiChildren = getChildren(teiNode) as XmlNode[];

  // Extract title from teiHeader
  const title = extractTitle(teiChildren);

  // Extract cast list
  const castList = extractCastList(teiChildren, playId);

  // Extract acts/scenes from text body
  const bodyNode = findDeepFirst(teiChildren, "body");
  if (!bodyNode) throw new Error("No <body> element found");
  const bodyChildren = getChildren(bodyNode);

  // Collect top-level structural divs in document order: acts + prologues + epilogues + inductions
  const TOP_DIV_TYPES = ["act", "prologue", "epilogue", "induction"];
  const topDivs = collectByAttrValues(bodyChildren, "div", "@_type", TOP_DIV_TYPES);

  let speechIndex = 0;
  // Stage-direction ids are positional ("Ham-stg-12") and saved projects refer to them.
  const playStageIds = { prefix: playId, next: 0 };

  // Helper: parse <stage> and <sp> children from a node list into ScriptUnit[]
  function parseSceneUnits(children: unknown[], sceneId: string, stageIds = playStageIds): ScriptUnit[] {
    const units: ScriptUnit[] = [];
    // Who sings the next speech, as far as the text just before it says
    const noSong = { singers: [] as string[], isAnnounced: false, goesOn: false };
    let song = noSong;
    // The heading above the next speech, or above a song that can go on in the next one
    let heading: StageDirection | undefined;
    const addHeading = (node: unknown, direction: Omit<StageDirection, "type" | "id">) => {
      heading = { type: "stage", id: getAttr(node, "@_xml:id")!, ...direction };
      units.push(heading);
    };
    // Shared verse line chain: accumulates text of part="I" lines so part="F"/"I"+prev
    // fragments can be indented proportionally. Resets per scene (shared lines don't span scenes).
    const partCtx = { accumulatedText: "" };
    for (const child of children) {
      const tagName = getTagName(child);
      if (tagName === "#text") continue; // whitespace between elements
      if (tagName === "head") {
        // "EPILOGUE, spoken by Prospero."
        const directions = getChildren(child).filter((c) => getTagName(c) === "stage");
        for (const stage of directions) addHeading(stage, readDirections(stage)[0]);
      } else if (tagName === "label") {
        // <label>Song.</label>, which has an id of its own: those of the directions must not move. The lines are marked as sung
        const text = extractAllText(getChildren(child));
        addHeading(child, { text, characters: [], stageType: "business" });
        song = /\bsong\b|\bsings\b/i.test(text) ? { ...noSong, singers: [ANYONE] } : noSong;
      } else if (tagName === "stage") {
        // "The rest shall bear this burden:" stands before words that name no speaker
        const isAnnounced = /\bsong\b|\bburden\b/i.test(extractAllText(getChildren(child)));
        song = { singers: singersIn(child), isAnnounced, goesOn: false };
        for (const direction of readDirections(child)) {
          units.push({ type: "stage", id: `${stageIds.prefix}-stg-${stageIds.next++}`, ...direction });
        }
      } else if (tagName === "sp") {
        const speakers = charactersIn(child);
        const singers = speakers.filter((id) => includesSinger(song.singers, [id]));
        // A song goes on in the next speech when that is a stanza too, or has the same singers
        const isSung = song.goesOn
          ? !containsTag([child], "p") && (containsTag([child], "lg") || singers.length > 0)
          : song.singers.includes(ANYONE) || singers.length > 0 || (song.isAnnounced && !findFirst(getChildren(child), "speaker"));
        song = noSong;
        try {
          const speechUnits = parseSpeech(child, playId, speechIndex, castList, isSung, partCtx);
          speechIndex++;
          units.push(...speechUnits);
          if (heading?.heads && !isSung) heading = undefined;
          if (heading) heading.heads = [...heading.heads ?? [], ...speechUnits.filter((unit) => unit.type === "speech").map(({ id }) => id)];
          const last = speechUnits.at(-1);
          if (isSung && last?.type === "speech" && last.lines.at(-1)?.isSong) {
            song = { singers: singers.length > 0 ? singers : speakers, isAnnounced: false, goesOn: true };
          }
        } catch (e) {
          console.warn(`[TeiParser] Skipping malformed speech in ${sceneId}:`, e);
        }
      } else {
        song = noSong;
      }
    }
    return units;
  }

  const acts: Act[] = [];
  let actFallbackN = 0;

  for (const topDiv of topDivs) {
    const n = getAttr(topDiv, "@_n") ?? "";
    // The Two Noble Kinsmen calls its prologue <div type="act" n="prologue">
    const isActInName = getAttr(topDiv, "@_type") === "act" && TOP_DIV_TYPES.includes(n);
    const divType = isActInName ? n : getAttr(topDiv, "@_type");
    const divChildren = getChildren(topDiv);
    const divHeadText = headingOf(divChildren);

    // Determine act identity based on divType
    let actId: string;
    let actNum: number;
    let actTitle: string;
    let actDivType: Act["divType"];

    if (divType === "act") {
      actFallbackN++;
      actNum = parseInt(n || String(actFallbackN), 10);
      actId = `${playId}-a${actNum}`;
      actTitle = divHeadText || `Act ${actNum}`;
      actDivType = undefined; // "act" is the default
    } else if (divType === "prologue") {
      actNum = 0;
      // "aNaN" was a mistake, but saved projects refer to that prologue by it
      actId = isActInName ? `${playId}-aNaN` : `${playId}-prologue`;
      actTitle = divHeadText || "Prologue";
      actDivType = "prologue";
    } else if (divType === "induction") {
      actNum = 0;
      actId = `${playId}-induction`;
      actTitle = divHeadText || "Induction";
      actDivType = "induction";
    } else {
      // "epilogue"
      actNum = 999;
      actId = `${playId}-epilogue`;
      actTitle = divHeadText || "Epilogue";
      actDivType = "epilogue";
    }

    // Collect scene, chorus, epilogue, and prologue divs within this structural div
    // (e.g. Henry V: choruses + epilogue are nested inside act divs)
    const sceneDivs = collectSceneDivs(divChildren);

    let scenes: Scene[];

    if (sceneDivs.length === 0) {
      // No inner scene divs — whole div is one synthetic scene
      // (e.g. Henry V Prologue: direct <sp>/<stage> children, no <div type="scene">)
      const syntheticId = `${actId}-s1`;
      const units = parseSceneUnits(divChildren, syntheticId);
      scenes = units.length > 0
        ? [{ id: syntheticId, number: 1, title: actTitle, units }]
        : [];
    } else {
      let sceneFallbackN = 0;
      let chorusIdx = 0;
      scenes = sceneDivs.map((sceneDiv) => {
        // A scene the source mislabels as type="act" (King Lear 4.4) is an ordinary scene.
        const isMislabelled = isMislabelledScene(sceneDiv);
        const sceneType = isMislabelled ? "scene" : getAttr(sceneDiv, "@_type") ?? "scene";
        const isChorus = sceneType === "chorus";
        const isEpilogue = sceneType === "epilogue";
        const isPrologue = sceneType === "prologue";
        const isSpecial = isChorus || isEpilogue || isPrologue;
        if (!isSpecial) sceneFallbackN++;
        const headNum = isMislabelled ? sceneHeadNumber(sceneDiv) : undefined;
        const sceneNum = headNum ?? parseInt(getAttr(sceneDiv, "@_n") || String(sceneFallbackN), 10);
        const sceneChildren = getChildren(sceneDiv);
        const defaultTitle = isChorus ? "Chorus"
          : isEpilogue ? "Epilogue"
          : isPrologue ? "Prologue"
          : `Scene ${sceneNum}`;
        const sceneId = isChorus
          ? `${actId}-chorus${chorusIdx++}`
          : isEpilogue
          ? `${actId}-epilogue`
          : isPrologue
          ? `${actId}-prologue`
          : `${actId}-s${sceneNum}`;

        // Recovered scenes number their stage directions separately. The play-wide counter must
        // not move, or every later SD id would shift and saved cuts would land on the wrong SD.
        const units = parseSceneUnits(sceneChildren, sceneId, isMislabelled ? { prefix: sceneId, next: 0 } : playStageIds);

        const scene: Scene = {
          id: sceneId,
          number: isSpecial ? 0 : sceneNum,
          title: headingOf(sceneChildren) || defaultTitle,
          units,
        };
        if (isChorus) scene.sceneType = "chorus";
        else if (isEpilogue) scene.sceneType = "epilogue";
        else if (isPrologue) scene.sceneType = "prologue";
        return scene;
      });
    }

    const act: Act = {
      id: actId,
      number: actNum,
      title: actTitle,
      scenes,
    };
    if (actDivType) act.divType = actDivType;
    acts.push(act);
  }

  // Whoever speaks can be cast. The source leaves out the "others" of TNK 4.1
  const speakers = acts.flatMap((act) => act.scenes).flatMap((scene) => scene.units)
    .flatMap((unit) => (unit.type === "speech" ? unit.characterIds ?? [unit.characterId] : []));
  for (const id of new Set(speakers)) {
    if (!castList.some((c) => c.id === id)) castList.push({ id, name: characterIdToName(id, castList) });
  }

  return { id: playId, title, acts, castList, ...(PREFACES[playId] && { preface: PREFACES[playId] }) };
}

/** The heading of a div, without the direction in "EPILOGUE, spoken by Prospero." */
function headingOf(children: unknown[]): string {
  return collapseWhitespace(extractText(findFirst(children, "head"))).replace(/,$/, "");
}

const SCENE_DIV_TYPES = ["scene", "chorus", "epilogue", "prologue"];

/** The number in a "Scene N" heading, or undefined when the div has no such heading. */
function sceneHeadNumber(div: unknown): number | undefined {
  const match = extractText(findFirst(getChildren(div), "head")).match(/^\s*scene\s+(\d+)/i);
  return match ? parseInt(match[1], 10) : undefined;
}

/**
 * True for a div nested inside an act that the source tags type="act" but heads "Scene N".
 * King Lear 4.4 is encoded this way in the DraCor corpus; it used to be skipped entirely.
 */
function isMislabelledScene(div: unknown): boolean {
  return getTagName(div) === "div" && getAttr(div, "@_type") === "act" && sceneHeadNumber(div) !== undefined;
}

/** Collect the scene-level divs inside a structural div, in document order. */
function collectSceneDivs(nodes: unknown[]): unknown[] {
  return nodes.flatMap((node) => {
    if (getTagName(node) === "div" && (SCENE_DIV_TYPES.includes(getAttr(node, "@_type") ?? "") || isMislabelledScene(node))) {
      return [node];
    }
    return collectSceneDivs(getChildren(node));
  });
}

/** Stanza types printed with every second line indented. The other types are rhyme schemes ("AABBcDDc"). */
const POEM_LG_TYPES = new Set([
  "quatrain", "couplet", "sonnet", "verse", "tercet", "triplet",
  "sestet", "octave", "refrain", "distich", "strophe",
]);

/** "Sings.", "They sing.", "singing"; not "in song and dance" or "Catch sung" */
const SINGS = /\bsings?\b|\bsinging\b/i;
const ANYONE = "*";

/** Who a direction says is singing. A delivery note such as "Sings." is about whoever speaks next. */
function singersIn(stage: unknown): string[] {
  return readDirections(stage).flatMap((direction) =>
    !SINGS.test(direction.text) ? [] : direction.stageType === "delivery" ? [ANYONE] : direction.characters
  );
}

/** Members of a group share the start of their ids: #FAIRIES.TITANIA.0.1_MND, #FAIRIES.TITANIA_MND */
function includesSinger(singers: string[], speakers: string[]): boolean {
  const group = (id: string) => id.split(/[._]/)[0];
  return singers.some((s) => s === ANYONE || speakers.some((c) => group(c) === group(s)));
}

/**
 * Parse a <sp> element into one or more ScriptUnit objects.
 *
 * Returns an array because a single <sp> can contain embedded <stage> elements
 * (e.g. "Enter Macbeth with bloody daggers." mid-speech), splitting it into
 * [Speech(lines-before), StageDirection, Speech(lines-after), ...].
 *
 * Pre-speech <stage> elements (before the first <l>) are absorbed into the
 * speaker tag as "[text]" so they render inline: "MACBETH, [within]".
 *
 * partCtx carries the accumulated text of part="I" lines across speeches
 * so part="F"/part="I"+prev fragments can be proportionally indented.
 */
function parseSpeech(
  spNode: unknown,
  playId: string,
  index: number,
  castList: Character[],
  /** True when what comes before this speech says that it is sung */
  isSung: boolean,
  /** Shared-line chain context — persists across speeches within a scene */
  partCtx: { accumulatedText: string },
): ScriptUnit[] {
  const id = getAttr(spNode, "@_xml:id") || `${playId}-sp-${index}`;
  const whoRaw = getAttr(spNode, "@_who") || "";
  // Collect all character IDs from the who="" attribute (may be space-separated list)
  const allCharacterIds = [...new Set(whoRaw.split(/\s+/).filter((w) => w.startsWith("#")))];
  const characterId = allCharacterIds[0] || whoRaw;
  // Only set characterIds when multiple speakers are listed
  const characterIds = allCharacterIds.length > 1 ? allCharacterIds : undefined;

  const spChildren = getChildren(spNode);
  const speakerNode = findFirst(spChildren, "speaker");
  // Use canonical name from castList (avoids alias names like GANYMEDE for Rosalind)
  const castName = castList.find((c) => c.id === characterId)?.name.toUpperCase();
  const speakerTagName = speakerNode ? extractAllText(getChildren(speakerNode)).trim() : castName ?? "";
  const characterName = castName ?? speakerTagName;

  // Segments: each embedded mid-speech <stage> creates a boundary.
  // segments[i] = lines for speech part i; embSds[i] = stage node emitted after segment i.
  const segments: Line[][] = [[]];
  const embSds: unknown[] = [];
  const result: ScriptUnit[] = [];
  let lineIndex = 0;
  let hasAnyLines = false; // true once the first <l>/<p>/<lg>/... is encountered
  // Delivery note from a pre-speech <stage> (e.g. "[within]") — rendered inline after char name
  let deliveryNote: string | undefined;

  // A song in verse lasts until the next direction or until prose. One in prose is a single <p>.
  let song: "none" | "starts" | "goes on" = isSung ? "starts" : "none";
  const isSungVerse = () => {
    if (song === "starts") song = "goes on";
    return song === "goes on";
  };
  const isSungProse = () => {
    const isSungHere = song === "starts";
    song = "none";
    return isSungHere;
  };

  for (const child of spChildren) {
    const tag = getTagName(child);
    if (tag === "speaker") continue;

    if (tag === "stage") {
      const isCue = includesSinger(singersIn(child), allCharacterIds);
      // ", as Moonshine" beside the name does not end a song that was announced before the speech
      if (isCue) song = "starts";
      else if (hasAnyLines) song = "none";
      if (!hasAnyLines && getAttr(child, "@_type") === "entrance") {
        // ", returning" beside the name: it brings the speaker on stage, which a delivery note cannot do
        const [entrance] = readDirections(child);
        result.push({ type: "stage", id: `${id}-entrance`, ...entrance, text: entrance.text.replace(/^,\s*/, "") });
      } else if (!hasAnyLines) {
        // ── Pre-speech stage: capture as delivery note ──────────────────────────
        // e.g. <stage type="location">, within</stage> → deliveryNote="[within]"
        const sdText = extractAllText(getChildren(child)).trim();
        if (sdText) {
          const noteText = sdText.startsWith(",") ? sdText.slice(1).trim() : sdText;
          deliveryNote = `${deliveryNote ? `${deliveryNote} ` : ""}[${noteText}]`;
        }
      } else {
        // ── Mid-speech stage: split the speech here ─────────────────────────────
        embSds.push(child);
        segments.push([]);
      }
      continue;
    }

    if (tag === "l") {
      // Verse line: <l xml:id="ftln-NNNN" n="1.1.1" part="I|F" prev="#ftln-N">text</l>
      //
      // Shared verse line encoding (DraCor):
      //   part="I" (no prev)  → first fragment; start accumulating; no indent
      //   part="I" + prev=    → middle fragment; indent by accumulated length, then append text
      //   part="F"            → final fragment; indent by accumulated length, then reset
      //   (no part)           → reset accumulation
      const lineId = getAttr(child, "@_xml:id") || `${id}-l-${lineIndex}`;
      const n = getAttr(child, "@_n") || "";
      const ftln = parseFtln(lineId, n);
      const partAttr = getAttr(child, "@_part") ?? "";
      const prevAttr = getAttr(child, "@_prev") ?? "";
      const lChildren = getChildren(child);
      // A quoted letter can start inside a verse line and run on over <lb> markers (H8 3.1).
      if (containsTag(lChildren, "lb")) {
        const run = splitProseByLb(lChildren, id, lineIndex, isSungVerse(), { lineId, ftln });
        for (const rl of run) {
          segments[segments.length - 1].push(rl);
          lineIndex++;
          hasAnyLines = true;
        }
        partCtx.accumulatedText = "";
        continue;
      }
      const line = readVerseLine(child, lineId, ftln);
      if (line) {
        if (line.stageNote && !line.stageNotePre) {
          const singers = lChildren.filter((c) => getTagName(c) === "stage").flatMap(singersIn);
          song = includesSinger(singers, allCharacterIds) ? "starts" : "none";
        }
        // A short line among sung ones is a remark: "Oh, ho!"
        if (isSungVerse() && getAttr(child, "@_ana") !== "#short") line.isSong = true;
        const spoken = allWords(line);
        if (partAttr === "I" && !prevAttr) {
          // First fragment — start chain, no indent on this line
          partCtx.accumulatedText = spoken;
        } else if (partAttr === "I" && prevAttr) {
          // Middle fragment — indent by accumulated so far, then extend chain
          line.partIndent = true;
          if (partCtx.accumulatedText) line.partIndentChars = partCtx.accumulatedText.length;
          partCtx.accumulatedText = partCtx.accumulatedText + " " + spoken;
        } else if (partAttr === "F") {
          // Final fragment — indent by full accumulated chain
          line.partIndent = true;
          if (partCtx.accumulatedText) line.partIndentChars = partCtx.accumulatedText.length;
          partCtx.accumulatedText = "";
        } else {
          // Non-shared line resets the chain
          partCtx.accumulatedText = "";
        }
        segments[segments.length - 1].push(line);
        lineIndex++;
        hasAnyLines = true;
      }
    } else if (tag === "p") {
      // Prose paragraph — split at <lb> markers
      const pChildren = getChildren(child);
      const proseLines = splitProseByLb(pChildren, id, lineIndex, isSungProse());
      for (const pl of proseLines) {
        segments[segments.length - 1].push(pl);
        lineIndex++;
        hasAnyLines = true;
      }
      partCtx.accumulatedText = "";
    } else if (tag === "ab") {
      // <ab> prose wrapper — treat as single line
      const lineId = getAttr(child, "@_xml:id") || `${id}-ab-${lineIndex}`;
      const n = getAttr(child, "@_n") || "";
      const ftln = parseFtln(lineId, n);
      const abChildren = getChildren(child);
      if (containsTag(abChildren, "lb") || containsTag(abChildren, "l")) {
        // Wrapper around a song or letter that has its own line structure
        for (const al of splitProseByLb(abChildren, id, lineIndex, isSungVerse())) {
          segments[segments.length - 1].push(al);
          lineIndex++;
          hasAnyLines = true;
        }
      } else {
        const text = extractAllText(abChildren).trim();
        if (text) {
          segments[segments.length - 1].push({ id: lineId, ftln, text, ...(isSungVerse() && { isSong: true }) });
          lineIndex++;
          hasAnyLines = true;
        }
      }
      partCtx.accumulatedText = "";
    } else if (tag === "lg") {
      const lgType = (getAttr(child, "@_type") ?? "").toLowerCase();
      if (lgType === "song" || /\bsong\b/i.test(extractText(findFirst(getChildren(child), "head")))) song = "starts";
      const lgLines = extractLgLines(child, id, lineIndex, isSungVerse(), POEM_LG_TYPES.has(lgType));
      for (const ll of lgLines) {
        segments[segments.length - 1].push(ll);
        lineIndex++;
        hasAnyLines = true;
      }
      partCtx.accumulatedText = "";
    } else if (tag === "seg") {
      // The Two Noble Kinsmen has each song or poem whole in a <seg>, so what follows is not sung
      for (const line of extractLgLines(child, id, lineIndex, getAttr(child, "@_type") === "song", false)) {
        segments[segments.length - 1].push(line);
        lineIndex++;
        hasAnyLines = true;
      }
      song = "none";
      partCtx.accumulatedText = "";
    } else if (tag === "q") {
      // <q> quotation block — a song, other verse, or a prose letter split by <lb>
      if (getAttr(child, "@_type") === "song") song = "starts";
      const isSong = isSungVerse();
      const qLines = containsTag(getChildren(child), "lb")
        ? splitProseByLb([child], id, lineIndex, isSong)
        : extractLgLines(child, id, lineIndex, isSong, true);
      for (const ql of qLines) {
        segments[segments.length - 1].push(ql);
        lineIndex++;
        hasAnyLines = true;
      }
      partCtx.accumulatedText = "";
    }
  }

  const hasSplit = embSds.length > 0;

  segments.forEach((segLines, si) => {
    if (segLines.length > 0) {
      const speech: Speech = {
        type: "speech",
        // A speech with no direction between its lines keeps the id from the text
        id: hasSplit ? `${id}-p${si}` : id,
        characterId,
        ...(characterIds ? { characterIds } : {}),
        characterName,
        speakerTag: speakerTagName,
        lines: segLines,
        lineCount: segLines.length,
      };
      if (segLines.some((l) => l.isSong)) speech.isSong = true;
      // Only the first segment inherits the delivery note (pre-speech qualifier belongs to the opener)
      if (si === 0 && deliveryNote) speech.deliveryNote = deliveryNote;
      result.push(speech);
    }
    if (si < embSds.length) {
      const sdId = `${id}-emb-stg-${si}`;
      const isMixed = getAttr(embSds[si], "@_type") === "mixed";
      readDirections(embSds[si]).forEach((direction, i) => {
        result.push({ type: "stage", id: isMixed ? `${sdId}-${i}` : sdId, ...direction });
      });
    }
  });

  // Edge case: no lines at all (speech has only speaker tag + pre-speech SDs)
  // Still emit a zero-line speech so the delivery note is visible.
  if (result.length === 0) {
    const emptySpeech: Speech = {
      type: "speech",
      id,
      characterId,
      characterName,
      speakerTag: speakerTagName,
      lines: [],
      lineCount: 0,
    };
    // A reply that is missing in the source: <gap reason="lost"/>
    if (deliveryNote || containsTag(spChildren, "gap")) emptySpeech.deliveryNote = deliveryNote ?? "[…]";
    result.push(emptySpeech);
  }

  return result;
}

/** The characters in a node's `who`. Some directions list the same one twice. */
function charactersIn(node: unknown): string[] {
  return [...new Set((getAttr(node, "@_who") ?? "").split(/\s+/).filter((w) => w.startsWith("#")))];
}

/**
 * The directions in a <stage>. One of type "mixed" holds several, such as a dance and then an
 * exit, each in a <stage> of its own.
 */
function readDirections(stage: unknown): Omit<StageDirection, "type" | "id">[] {
  // Words between the parts ("and") go with the part before them, those at the start with the first
  const parts: { node: unknown; content: unknown[] }[] = [];
  let opening: unknown[] = [];
  for (const child of getAttr(stage, "@_type") === "mixed" ? getChildren(stage) : []) {
    if (getTagName(child) === "stage") {
      parts.push({ node: child, content: [...opening, ...getChildren(child)] });
      opening = [];
    } else (parts.at(-1)?.content ?? opening).push(child);
  }
  return (parts.length > 0 ? parts : [{ node: stage, content: getChildren(stage) }]).map(({ node, content }) => {
    const type = getAttr(node, "@_type") as StageDirection["stageType"] | "dumbshow";
    const text = extractAllText(content);
    // A dumbshow is mimed: show and time it like a dance
    const stageType = type === "dumbshow" ? "business" : type;
    // An entrance or exit that mentions a song is still only an entrance or exit
    const isContent = !stageType || stageType === "business" || stageType === "delivery";
    return {
      text,
      characters: charactersIn(node),
      stageType,
      isSong: (isContent && /\bsong\b|\bsings\b|\bsinging\b/i.test(text)) || undefined,
      isDance: type === "dumbshow" || (isContent && /\bdance\b|\bdances\b|\bdancing\b/i.test(text)) || undefined,
    };
  });
}

function extractTitle(teiChildren: unknown[]): string {
  const titleStmtNode = findDeepFirst(teiChildren, "titleStmt");
  if (!titleStmtNode) return "Unknown Play";
  const titleNode = findFirst(getChildren(titleStmtNode), "title");
  return titleNode ? extractAllText(getChildren(titleNode)).trim() : "Unknown Play";
}

function extractCastList(teiChildren: unknown[], playId: string): Character[] {
  const castListNode = findDeepFirst(teiChildren, "castList");
  if (!castListNode) return [];

  const chars: Character[] = [];
  const castItems = collectAll(getChildren(castListNode), "castItem");

  for (const item of castItems) {
    // sameAs="#CharId_PlayId" is the authoritative ID
    const sameAs = getAttr(item, "@_sameAs");
    if (!sameAs) continue;
    const id = sameAs.startsWith("#") ? sameAs : `#${sameAs}`;

    const itemChildren = getChildren(item);
    const roleNode = findFirst(itemChildren, "role");
    const nameNode = roleNode ? findFirst(getChildren(roleNode), "name") : null;
    // Some castItems use <role><name>King Claudius</name></role>,
    // others use <role>A Lord</role> (text directly in <role>, no <name> child).
    // When the TEI provides a name, use it verbatim — it's authored by Folger editors.
    // Only unnamed members of a group get a name made from their id.
    const teiName = nameNode
      ? extractAllText(getChildren(nameNode)).trim().replace(/\s+/g, " ")
      : roleNode
        ? extractAllText(getChildren(roleNode)).trim().replace(/\s+/g, " ")
        : null;
    const name = teiName ?? characterIdToName(id, []);

    if (!chars.find((c) => c.id === id)) {
      chars.push({ id, name });
    }
  }

  void playId;
  return chars.map((c) => (isUnidentified(c.id) ? { ...c, name: characterIdToName(c.id, chars) } : c));
}

/** The source numbers some members of a group apart: "#MESSENGERS.X.1_R3" beside "#MESSENGERS.1_R3". */
const isUnidentified = (id: string) => id.includes(".X.");

const ORDINALS = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth"];

/** Said of a group: SOLDIERS.ROMAN */
const ADJECTIVES = new Set([
  "ENGLISH", "FRENCH", "SCOTTISH", "WELSH", "DUTCH", "ROMAN", "TROJAN", "GREEK", "VENETIAN", "FLORENTINE", "PADUAN",
  "MILANESE", "EGYPTIAN", "TURKISH", "DANISH", "PERSIAN", "BOHEMIAN", "SPANISH", "IRISH", "GERMAN", "VIENNESE",
  "VOLSCIAN", "BRITON", "REBEL", "COURT",
]);
/** What the members of a group are, not whose they are: ATTENDANTS.GUARDS */
const KINDS = new Set(["GUARDS", "CARRIERS", "GENTLEMEN", "KINGS", "NYMPHS", "REAPERS", "BROTHERS", "CAPTAINS"]);

/**
 * A readable name for a character whom the cast list does not name. In the ids, groups are in capitals and names are not:
 *
 *   #LadyMortimer_1H4           Lady Mortimer
 *   #SPIRITS.Juno_Tmp           Juno
 *   #PLAYERS.King_Ham           Player King
 *   #Marina.Infant_Per          Infant Marina
 *   #SENATORS.X_Tim             A Senator
 *   #PLEBEIANS.0_JC             A Plebeian (the source says "some of the Plebeians")
 *   #SOLDIERS.ROMAN_Cor         Roman Soldiers
 *   #ATTENDANTS.GUARDS_Ham      Attendant Guards
 *   #FOLLOWERS.LAERTES_Ham      Laertes' Followers
 *   #LORDS.COURT.2_AWW          Second Court Lord
 *   #SERVANTS.BAPTISTA.0.1_Shr  Baptista's First Servant
 *   #MESSENGERS.X.1_R3          First Messenger (2), as the cast list has another First Messenger
 */
export function characterIdToName(id: string, castList: Character[]): string {
  const parts = id.replace(/^#|_[^_]*$/g, "").split(".");
  const [group, ...qualifiers] = parts.filter((p) => !/^\d+$/.test(p));
  const last = parts[parts.length - 1];

  if (/[a-z]/.test(last)) {
    const name = splitCamelCase(last);
    if (last === group) return name;
    if (group === "PLAYERS") return `Player ${name}`;
    return /[a-z]/.test(group) ? `${name} ${splitCamelCase(group)}` : name;
  }
  if (last === "X" && parts.length > 1) {
    return withArticle(toTitleCase(singular(parts[parts.length - 2])));
  }

  const isNumbered = /^\d+$/.test(last);
  const kinds = qualifiers.filter((q) => KINDS.has(q));
  const name = [
    ...qualifiers.filter((q) => q !== "X" && !ADJECTIVES.has(q) && !KINDS.has(q)).map((q) => q + (q.endsWith("S") ? "'" : "'S")),
    ...(isNumbered ? [ORDINALS[Number(last)] ?? `${last}th`] : []),
    ...qualifiers.filter((q) => ADJECTIVES.has(q)),
    isNumbered || kinds.length > 0 ? singular(group) : group,
    ...(isNumbered ? kinds.map(singular) : kinds),
  ].filter(Boolean).map(toTitleCase).join(" ");
  if (last === "0") return name.includes("'") ? name : withArticle(name);
  const isTaken = castList.some((c) => c.name === name && c.id !== id && [c.id, id].some(isUnidentified));
  return isTaken ? `${name} (2)` : name;
}

function withArticle(name: string): string {
  return `${/^[AEIOU]/.test(name) ? "An" : "A"} ${name}`;
}

function toTitleCase(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/** LADIES → LADY, WITCHES → WITCH, SQUIRES → SQUIRE, FISHERMEN → FISHERMAN */
function singular(group: string): string {
  return group.replace(/MEN$/, "MAN").replace(/IES$/, "Y").replace(/(CH|SS)ES$|([^S])S$/, "$1$2");
}

/** MayorOfCoventry → Mayor of Coventry, HenryVII → Henry VII */
function splitCamelCase(name: string): string {
  return name.replace(/([a-z])(?=[A-Z])/g, "$1 ").replace(/ Of /g, " of ");
}

// --- XML traversal helpers ---

/**
 * In fast-xml-parser's preserveOrder mode, each node is:
 *   { tagName: [ { ":@": { attrs } }, ...children ] }
 * or a text node:
 *   { "#text": "string" }
 */

function getTagName(node: unknown): string | null {
  if (!node || typeof node !== "object") return null;
  const keys = Object.keys(node as object).filter((k) => k !== ":@");
  return keys[0] || null;
}

function getAttrs(node: unknown): Record<string, string> {
  if (!node || typeof node !== "object") return {};
  const n = node as XmlNode;
  const attrObj = n[":@"];
  if (!attrObj || typeof attrObj !== "object") return {};
  return attrObj as Record<string, string>;
}

function getAttr(node: unknown, attr: string): string | undefined {
  return getAttrs(node)[attr];
}

function getChildren(node: unknown): unknown[] {
  const tag = getTagName(node);
  if (!tag) return [];
  const n = node as XmlNode;
  const children = n[tag];
  return Array.isArray(children) ? children : [];
}

function findFirst(nodes: unknown[], tagName: string): unknown | null {
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const tag = getTagName(node);
    if (tag === tagName) return node;
    // Skip ":@" entries
  }
  return null;
}

function findDeepFirst(nodes: unknown[], tagName: string): unknown | null {
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const tag = getTagName(node);
    if (tag === tagName) return node;
    const children = getChildren(node);
    const found = findDeepFirst(children, tagName);
    if (found) return found;
  }
  return null;
}

function collectAll(nodes: unknown[], tagName: string): unknown[] {
  const results: unknown[] = [];
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const tag = getTagName(node);
    if (tag === tagName) {
      results.push(node);
    }
    const children = getChildren(node);
    results.push(...collectAll(children, tagName));
  }
  return results;
}

function collectByAttr(
  nodes: unknown[],
  tagName: string,
  attr: string,
  value: string
): unknown[] {
  const results: unknown[] = [];
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const tag = getTagName(node);
    if (tag === tagName && getAttr(node, attr) === value) {
      results.push(node);
    } else {
      const children = getChildren(node);
      results.push(...collectByAttr(children, tagName, attr, value));
    }
  }
  return results;
}

/** Like collectByAttr but accepts multiple allowable values (in document order). */
function collectByAttrValues(
  nodes: unknown[],
  tagName: string,
  attr: string,
  values: string[]
): unknown[] {
  const results: unknown[] = [];
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const tag = getTagName(node);
    const val = getAttr(node, attr) ?? "";
    if (tag === tagName && values.includes(val)) {
      results.push(node);
      // Don't recurse into matching nodes so we don't find nested acts/scenes
    } else {
      results.push(...collectByAttrValues(getChildren(node), tagName, attr, values));
    }
  }
  return results;
}

function extractText(node: unknown): string {
  if (!node) return "";
  const children = getChildren(node);
  for (const child of children) {
    if (child && typeof child === "object" && "#text" in (child as object)) {
      return String((child as XmlNode)["#text"] || "");
    }
  }
  return "";
}

/** True when any descendant has the given tag. */
function containsTag(nodes: unknown[], tagName: string): boolean {
  return findDeepFirst(nodes, tagName) !== null;
}

/**
 * Collapse runs of whitespace, and close up the gap an inline element leaves before
 * punctuation ("<name>Ganymede </name>, to Corin").
 */
function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").replace(/(\w) ([,;:.!?])(?=\s|$)/g, "$1$2").trim();
}

/**
 * Same as extractAllText but skips top-level <stage> elements entirely.
 * Used for <l> and <lg><l> verse lines to exclude inline stage directions
 * from spoken text (they are captured separately as Line.stageNote).
 */
function extractAllTextSkippingStages(nodes: unknown[]): string {
  return collapseWhitespace(rawText(nodes, ["lb", "speaker", "stage"]));
}

/** Tags whose text is not part of what is around them */
const NOT_SPOKEN = ["lb", "speaker"];

/** All text inside the nodes, skipping <lb> line-break markers and <speaker> tags. */
function extractAllText(nodes: unknown[]): string {
  return tidyText(rawText(nodes, NOT_SPOKEN));
}

function tidyText(raw: string): string {
  // The source has spaces just inside parentheses: "( reads)" → "(reads)", "the sons( Lucius" → "the sons (Lucius"
  return collapseWhitespace(raw).replace(/([^\s(])\(\s+/g, "$1 (").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")");
}

function rawText(nodes: unknown[], skip: string[]): string {
  let text = "";
  for (const node of nodes) {
    const tag = getTagName(node);
    if (!tag) continue;
    if (tag === "#text") text += String((node as XmlNode)["#text"] || "");
    else if (tag === "gap") text += "[…]"; // editorial placeholder for missing/unclear source text
    else if (tag === "stage" && !skip.includes("stage")) text += ` ${rawText(getChildren(node), skip)} `; // an SD is never part of a word
    else if (!skip.includes(tag)) text += rawText(getChildren(node), skip);
  }
  return text;
}

type StageNote = Pick<Line, "stageNote" | "stageNoteType" | "stageNoteCharacters">;

/** Add a direction printed inside a line to what is noted for that place in it. */
function addToNote(note: StageNote, stage: unknown): StageNote {
  const text = extractAllText(getChildren(stage));
  if (text) note.stageNote = note.stageNote ? `${note.stageNote} ${text}` : text;
  const type = getAttr(stage, "@_type");
  if (type === HEADING) note.stageNoteType = "business";
  if (type === "entrance" || type === "exit") {
    note.stageNoteType = type;
    note.stageNoteCharacters = charactersIn(stage);
  } else if (!note.stageNoteType && charactersIn(stage).length > 0) {
    note.stageNoteCharacters = [...new Set([...note.stageNoteCharacters ?? [], ...charactersIn(stage)])]; // "They kiss."
  }
  return note;
}

/** Stands for a <head> inside a song or poem, which is read as a direction above its first line */
const HEADING = "heading";

/** What a line is made of: words, and the directions between them */
type LinePart = string | { stage: unknown };

/**
 * Put the directions of a line between the words they stand between. Two with no word between them are one.
 * @param tidy makes the text from the words as they are in the source
 */
function placeDirections(line: Line, all: LinePart[], tidy: (raw: string) => string) {
  const parts = all.filter((part) => typeof part === "string" || extractAllText(getChildren(part.stage)));
  if (parts.every((part) => typeof part === "string")) return;
  const first = parts.findIndex((part) => typeof part !== "string");
  const notes: Array<{ wordsBefore: string; note: StageNote }> = [];
  let words = ""; // all after the first direction
  let isWordBetween = false;
  for (const part of parts.slice(first)) {
    if (typeof part === "string") {
      words += part;
      isWordBetween ||= /[\p{L}\p{N}]/u.test(part);
      continue;
    }
    if (notes.length === 0 || isWordBetween) notes.push({ wordsBefore: words, note: {} });
    addToNote(notes[notes.length - 1].note, part.stage);
    isWordBetween = false;
  }

  const [{ note }, ...later] = notes;
  const before = tidy(parts.slice(0, first).join(""));
  const after = tidy(words);
  // Some closing brackets stand outside their direction: "<stage>( They kiss.</stage>) How now?"
  const isBracketOutside = /^\([^)]*$/.test(note.stageNote!) && after.startsWith(")");
  Object.assign(line, note, { text: isBracketOutside ? after.slice(1).trimStart() : after });
  if (isBracketOutside) line.stageNote += ")";
  if (before) line.stageNotePre = before;
  if (later.length === 0) return;
  line.laterNotes = later.map(({ wordsBefore, note: { stageNote, ...rest } }, i) => {
    const characters = wordsBefore.replace(/\s/g, "").length - (isBracketOutside ? 1 : 0);
    return { ...rest, stageNote: stageNote!, at: placeAfter(line.text, characters), number: i + 2 };
  });
}

/** Where the next word begins after so many characters of a text, spaces not counted */
function placeAfter(text: string, characters: number): number {
  let at = 0;
  for (let left = characters; left > 0; at++) if (/\S/.test(text[at])) left--;
  while (at < text.length && /\s/.test(text[at])) at++;
  return at;
}

/** Add a direction that stands after a whole line. */
function addDirectionAfter(line: Line, stage: unknown) {
  if (!extractAllText(getChildren(stage))) return;
  const last = line.laterNotes?.at(-1);
  if (!line.stageNote) Object.assign(line, addToNote({}, stage), { stageNotePre: line.text, text: "" });
  else if (!line.text) addToNote(line, stage);
  else if (last?.at === line.text.length) addToNote(last, stage);
  else {
    const { stageNote, ...rest } = addToNote({}, stage);
    line.laterNotes = [...line.laterNotes ?? [], { ...rest, stageNote: stageNote!, at: line.text.length, number: (last?.number ?? 1) + 1 }];
  }
}

/** Everything spoken in a line, on both sides of a direction inside it. */
function allWords(line: Line): string {
  return [line.stageNotePre, line.text].filter(Boolean).join(" ");
}

/** The words of an <l>, and any direction printed inside it. Null when it has no words. */
function readVerseLine(node: unknown, id: string, ftln: number): Line | null {
  const children = getChildren(node);
  const text = extractAllTextSkippingStages(children);
  if (!text) return null;
  const line: Line = { id, ftln, text };
  if (children.some((c) => getTagName(c) === "stage")) {
    placeDirections(line, children.map((c) => (getTagName(c) === "stage" ? { stage: c } : rawText([c], NOT_SPOKEN))), tidyText);
  }
  return line;
}

/**
 * Recursively extract lines from an <lg> (line-group/stanza) element.
 * <lg> can contain <l>, <lg> (nested stanzas), and <p>/<ab> elements.
 * @param isSong whether the lines are sung
 * @param indent whether every second line is indented, as the Folger editions print quatrains
 * @param stanzaPos position within the stanza, which nested stanzas continue
 */
function extractLgLines(lgNode: unknown, speechId: string, startIndex: number, isSong: boolean, indent: boolean, stanzaPos = { n: 0 }): Line[] {
  const lines: Line[] = [];
  let lineIndex = startIndex;
  let heading: unknown[] = []; // "Apemantus’ grace."
  for (const child of getChildren(lgNode)) {
    const tag = getTagName(child);
    if (tag === "head") {
      heading = [{ stage: getChildren(child), ":@": { "@_type": HEADING } }];
    } else if (tag === "l") {
      const lineId = getAttr(child, "@_xml:id") || `${speechId}-lg-l-${lineIndex}`;
      const n = getAttr(child, "@_n") || "";
      const ftln = parseFtln(lineId, n);
      const line = readVerseLine({ l: [...heading, ...getChildren(child)] }, lineId, ftln);
      if (line) {
        heading = [];
        if (isSong) line.isSong = true;
        if (indent && stanzaPos.n % 2 === 1) {
          line.poemIndent = true;
        }
        stanzaPos.n++;
        lines.push(line);
        lineIndex++;
      }
    } else if (tag === "stage" && lines.length > 0) {
      // A direction between two lines of a stanza follows the line before it
      addDirectionAfter(lines[lines.length - 1], child);
    } else if (tag === "lg") {
      const nested = extractLgLines(child, speechId, lineIndex, isSong, indent, stanzaPos);
      for (const l of nested) { lines.push(l); lineIndex++; }
    } else if (tag === "p") {
      const pChildren = getChildren(child);
      const proseLines = splitProseByLb(pChildren, speechId, lineIndex, isSong);
      for (const pl of proseLines) {
        if (indent && stanzaPos.n % 2 === 1) {
          pl.poemIndent = true;
        }
        stanzaPos.n++;
        lines.push(pl);
        lineIndex++;
      }
    } else if (tag === "ab") {
      const lineId = getAttr(child, "@_xml:id") || `${speechId}-lg-ab-${lineIndex}`;
      const n = getAttr(child, "@_n") || "";
      const ftln = parseFtln(lineId, n);
      const text = extractAllText(getChildren(child)).trim();
      if (text) {
        const line: Line = { id: lineId, ftln, text };
        if (isSong) line.isSong = true;
        if (indent && stanzaPos.n % 2 === 1) {
          line.poemIndent = true;
        }
        stanzaPos.n++;
        lines.push(line);
        lineIndex++;
      }
    }
  }
  return lines;
}

/**
 * Split prose into Line objects, one per <lb> marker.
 * Each <lb xml:id="ftln-N"/> marks the start of a new line; the text following it
 * (up to the next <lb> or end of the content) is that line's content.
 *
 * <lb> markers can sit inside quotations — a letter read aloud is
 * <p><q type="letter">text <lb/>text</q></p> — so inline elements are walked, not flattened.
 * Text is never discarded: if no <lb> has been seen yet, the line gets a synthetic id.
 *
 * @param isSong whether the lines are sung, until a direction at the start of a line says otherwise
 * @param start id/ftln for text that precedes the first <lb> (used when an <l> contains <lb>s)
 */
function splitProseByLb(
  nodes: unknown[],
  speechId: string,
  startIndex: number,
  isSong: boolean,
  start?: { lineId: string; ftln: number },
): Line[] {
  const lines: Line[] = [];
  let currentLbId = start?.lineId ?? "";
  let currentFtln = start?.ftln ?? 0;
  let parts: LinePart[] = [];
  let lineIndex = startIndex;

  const wordsOf = (its: LinePart[]) => collapseWhitespace(its.filter((part) => typeof part === "string").join(""));

  function flush() {
    const text = wordsOf(parts);
    if (!text) {
      parts = parts.filter((part) => typeof part !== "string"); // a direction with no words beside it is about the next line
      return;
    }
    const line: Line = { id: currentLbId || `${speechId}-t-${lineIndex}`, ftln: currentFtln, text };
    if (isSong) line.isSong = true;
    if (parts.some((part) => typeof part !== "string")) placeDirections(line, parts, collapseWhitespace);
    lines.push(line);
    lineIndex++;
    currentLbId = ""; // this id is spent; any further text before the next <lb> needs its own
    parts = [];
  }

  function walk(children: unknown[]) {
    for (const child of children) {
      if (!child || typeof child !== "object") continue;
      const tag = getTagName(child);
      if (!tag) continue;

      if (tag === "#text") {
        parts.push(String((child as XmlNode)["#text"] || ""));
      } else if (tag === "lb") {
        // New line boundary — flush previous segment
        flush();
        currentLbId = getAttr(child, "@_xml:id") || `${speechId}-lb-${lineIndex}`;
        currentFtln = parseFtln(currentLbId, getAttr(child, "@_n") || "");
      } else if (tag === "stage") {
        // Inline stage direction inside a prose paragraph (e.g. <stage type="delivery">To Helen.</stage>).
        parts.push({ stage: child });
        if (!wordsOf(parts.slice(0, parts.findIndex((part) => typeof part !== "string")))) isSong = singersIn(child).includes(ANYONE);
      } else if (tag === "l" || (["q", "lg", "ab"].includes(tag) && containsTag(getChildren(child), "l") && !containsTag(getChildren(child), "lb"))) {
        // Verse inside prose (<p><q type="song"><l>…</l></q></p>) — keep its own line structure.
        flush();
        const isSongText = getAttr(child, "@_type") === "song";
        const wrapped = tag === "l" ? { lg: [child] } : child;
        for (const vl of extractLgLines(wrapped, speechId, lineIndex, isSong || isSongText, !isSongText)) {
          lines.push(vl);
          lineIndex++;
        }
      } else if (containsTag(getChildren(child), "lb") || containsTag(getChildren(child), "l")) {
        walk(getChildren(child));
      } else {
        // Inline elements (e.g. <hi>, <w>, a short <q>) — extract their text
        parts.push(extractAllText(getChildren(child)));
      }
    }
  }

  walk(nodes);
  flush();
  return lines;
}

/** Parse ftln number from xml:id like "ftln-0042" or n attribute like "1.1.42" */
function parseFtln(xmlId: string, n: string): number {
  // Try xml:id first: "ftln-0042" → 42
  const idMatch = xmlId.match(/ftln-(\d+)/);
  if (idMatch) return parseInt(idMatch[1], 10);
  // Try n attribute: "1.1.42" → parse last segment
  if (n) {
    const parts = n.split(".");
    const last = parts[parts.length - 1];
    const num = parseInt(last, 10);
    if (!isNaN(num)) return num;
  }
  return 0;
}
