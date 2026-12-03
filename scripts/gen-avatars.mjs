// Interviewer portraits of the mock interview (#/mock, js/mock.js): writes icons/interviewers/<name>.svg (mouth closed)
// and <name>-talk.svg (mouth open; the room alternates the two while the interviewer speaks). Owner's choice 2026-12-03,
// style "A": Notionists by Zoish (CC0 1.0, public domain), drawn through DiceBear (MIT). The files are self-hosted and
// committed, so the site needs neither package. Run after changing a portrait below:
//   npm install --no-save @dicebear/core@9.4.2 @dicebear/notionists@9.4.2 && node scripts/gen-avatars.mjs
// Fixed ivory background (the light page colour, --bg #faf9f5): the black line art needs a light ground in both themes,
// and an opaque picture lets the open mouth cover the closed one.
import { mkdirSync, writeFileSync } from "node:fs";
import { createAvatar } from "@dicebear/core";
import * as notionists from "@dicebear/notionists";

const BASE = { seed: "hellokhedma", backgroundColor: ["faf9f5"], gestureProbability: 0, bodyIconProbability: 0,
  glassesProbability: 0, brows: ["variant01"], eyes: ["variant05"], nose: ["variant05"] };
const PEOPLE = {
  sarah: { hair: ["variant28"], body: ["variant16"], beardProbability: 0 },
  mehdi: { hair: ["variant05"], body: ["variant16"], beard: ["variant06"], beardProbability: 100 },
};
const MOUTH = { closed: "variant22", talk: "variant25" }; // gentle smile, open smile

mkdirSync("icons/interviewers", { recursive: true });
for (const [name, look] of Object.entries(PEOPLE)) {
  for (const [state, lips] of Object.entries(MOUTH)) {
    const file = `icons/interviewers/${name}${state === "talk" ? "-talk" : ""}.svg`;
    writeFileSync(file, createAvatar(notionists, { ...BASE, ...look, lips: [lips] }).toString() + "\n");
    console.log("gen-avatars:", file);
  }
}
