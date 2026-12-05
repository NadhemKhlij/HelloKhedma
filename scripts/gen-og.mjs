// Link preview images (Open Graph / Twitter card, 1200 x 630): icons/og.png (English) and icons/og-fr.png (French),
// used by index.html and the static pages of scripts/gen-pages.mjs. Same look as the newcomer's landing (js/welcome.js,
// css/input.css "land-*", light theme): warm ivory to saffron glow, the promise in Plus Jakarta Sans 800 with the saffron
// highlight, the logo mark of scripts/gen-icons.mjs. Fonts are the self-hosted ones in fonts/. Run by hand after
// changing the promise or the mark, and commit the PNGs:
//   node scripts/gen-og.mjs            (CHROME_PATH=/path/to/chrome if Playwright's own browser is not installed)
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const font = (f) => `data:font/woff2;base64,${readFileSync(`fonts/${f}`).toString("base64")}`;
const MARK = `<svg viewBox="0 0 64 64" width="72" height="72"><rect width="64" height="64" rx="14" fill="#1f1e1d"/>`
  + `<path d="M22 13V51M22 37a10.5 10.5 0 0 1 21 0V51" fill="none" stroke="#f5f4ef" stroke-width="7.5" stroke-linecap="round"/>`
  + `<circle cx="46" cy="14" r="5.5" fill="#9c83fd"/></svg>`;
const TEXT = {
  en: { pre: "The all-in-one toolkit to", hl: "land your next role.", sub: "Job offers from 10+ sources · CV score and CV maker · AI mock interviews · free courses",
    pill: "Free · no account needed" },
  fr: { pre: "L’outil tout-en-un pour", hl: "décrocher votre prochain poste.", sub: "Offres de plus de 10 sources · score et création de CV · entretiens blancs avec une IA · cours gratuits",
    pill: "Gratuit · sans compte" },
};
const html = (t) => `<!doctype html><html><head><style>
@font-face { font-family:"Plus Jakarta Sans"; font-weight:800; src:url(${font("plus-jakarta-sans-latin-800-normal.woff2")}) format("woff2"); }
@font-face { font-family:Inter; font-weight:500; src:url(${font("inter-latin-500-normal.woff2")}) format("woff2"); }
@font-face { font-family:Inter; font-weight:600; src:url(${font("inter-latin-600-normal.woff2")}) format("woff2"); }
* { box-sizing:border-box; margin:0; }
body { width:1200px; height:630px; padding:64px 80px; color:#1f1e1d; font-family:Inter,sans-serif; display:flex; flex-direction:column;
  background:radial-gradient(900px 560px at 50% 0, #ffe2b8 0%, #fff3df 50%, #faf9f5 85%) no-repeat, #faf9f5; }
.top { display:flex; align-items:center; gap:18px; font:600 34px Inter; letter-spacing:-.01em; }
.pill { margin-left:auto; font:600 22px Inter; background:#fff; border:1px solid #e8e2d6; border-radius:999px; padding:10px 22px; }
.pill::before { content:""; display:inline-block; width:12px; height:12px; border-radius:50%; background:#7758f5; margin-right:12px; vertical-align:1px; }
h1 { font:800 76px/1.06 "Plus Jakarta Sans"; letter-spacing:-.03em; margin-top:auto; max-width:1000px; }
.hl { background:linear-gradient(transparent 52%, #ffcf6e 52%, #ffcf6e 92%, transparent 92%); }
p { font:500 27px/1.4 Inter; color:#5b5750; margin-top:30px; max-width:1000px; }
</style></head><body><div class="top">${MARK}HelloKhedma<span class="pill">${t.pill}</span></div>
<h1>${t.pre} <span class="hl">${t.hl}</span></h1><p>${t.sub}</p></body></html>`;

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [lang, file] of [["en", "icons/og.png"], ["fr", "icons/og-fr.png"]]) {
  await page.setContent(html(TEXT[lang]));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file });
  console.log(`gen-og: ${file}`);
}
await browser.close();
