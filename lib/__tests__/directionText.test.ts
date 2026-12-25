import assert from "node:assert/strict";
import test from "node:test";
import { characterNames, charactersInText, namedInText, stageTypeInText } from "@/lib/cuts/directionText";
import { loadPlay, skipWithoutTexts } from "./helpers";

test("the words of a new direction say whether it is an entrance or an exit", () => {
  for (const text of ["Enter Brutus and Cassius", "enter ghost", "Re-enter Ghost", "Reenter Ghost", "Thunder. Enter three Witches.", "They enter."]) {
    assert.equal(stageTypeInText(text), "entrance", text);
  }
  for (const text of ["Exit", "Exeunt.", "They exit", "He exits, weeping.", "One exits with the Clerk.", "Exeunt all but Hamlet"]) {
    assert.equal(stageTypeInText(text), "exit", text);
  }
  for (const text of ["", "Ent", "They dance together.", "She begins to exit.", "Brutus blocks the exit.", "Cassius turns at his exit.", "Two doors: an exit and a window.", "He is about to enter.", "An entertainment"]) {
    assert.equal(stageTypeInText(text), "business", text);
  }
});

test("a new direction offers the characters it names", async () => {
  const play = await loadPlay("JC");
  const names = characterNames(play, { "#Casca_JC": "Old Casca" });
  const scenes = play.acts.flatMap((act) => act.scenes);
  const scene = (act: number, number: number) => play.acts[act - 1].scenes.find((s) => s.number === number)!;
  const named = (text: string, inScene = scene(4, 3)) => charactersInText(text, names, inScene).sort();

  // As their speeches call them, as the cast list does, and as this cut does
  assert.deepEqual(named("Enter Brutus and Cassius"), ["#Brutus_JC", "#Cassius_JC"]);
  assert.deepEqual(named("enter marcus brutus, reading"), ["#Brutus_JC"]);
  assert.deepEqual(named("Enter Old Casca"), ["#Casca_JC"]);
  // The one who speaks here, when there are several of the name
  const cinnas = play.castList.filter((c) => c.name === "Cinna").map((c) => c.id);
  assert.equal(cinnas.length, 2);
  for (const id of cinnas) {
    const where = scenes.find((s) => s.units.some((u) => u.type === "speech" && u.characterId === id))!;
    assert.deepEqual(named("Enter Cinna", where), [id]);
  }
  assert.deepEqual(named("Enter Cinna"), []);
  // Nobody that it does not move
  assert.deepEqual(named("Enter Brutus’s servant"), []);
  assert.deepEqual(named("Exeunt all but Brutus"), []);
  assert.deepEqual(named("They exit. Cassius remains."), []);
  assert.deepEqual(named("They exit"), []);
});

test("a name that means somebody else is no mention", { skip: skipWithoutTexts }, async () => {
  const named = async (playId: string, text: string, inScene: string[] = []) =>
    namedInText(text, characterNames(await loadPlay(playId)), (id) => inScene.includes(id));
  assert.deepEqual(await named("MV", "[as Balthazar, to Antonio]"), ["#Antonio_MV"]);
  assert.deepEqual(await named("Shr", "Enter Tranio as Lucentio"), ["#Tranio_Shr"]);
  assert.deepEqual(await named("JC", "As Casca strikes, the others rise"), ["#Casca_JC"]);
  assert.deepEqual(await named("H5", "Enter the King of England and Exeter", ["#KingOfFrance_H5"]), ["#Exeter_H5"]);
  assert.deepEqual(await named("H5", "He gives the King a paper", ["#KingOfFrance_H5"]), ["#KingOfFrance_H5"]);
  assert.deepEqual(await named("H5", "He gives the King a paper"), [], "a heading such as KING means only who speaks in the scene");
  assert.deepEqual(await named("Wiv", "Enter Sir John Falstaff with John"), ["#Falstaff_1H4", "#John_Wiv"]);
  assert.deepEqual(await named("AWW", "All exit.", ["#SOLDIERS_AWW"]), []);
  assert.deepEqual(await named("Err", "Enter the Duke with the Headsman"), ["#Duke_Err", "#Headsman_Err"], "the Headsman never speaks");
});
