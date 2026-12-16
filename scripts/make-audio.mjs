// Makes one book of audio with Piper and uploads it to a GitHub release. Usage: node scripts/make-audio.mjs 42
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";

const BOOKS = "Genesis,Exodus,Leviticus,Numbers,Deuteronomy,Joshua,Judges,Ruth,1 Samuel,2 Samuel,1 Kings,2 Kings,1 Chronicles,2 Chronicles,Ezra,Nehemiah,Esther,Job,Psalms,Proverbs,Ecclesiastes,Song of Solomon,Isaiah,Jeremiah,Lamentations,Ezekiel,Daniel,Hosea,Joel,Amos,Obadiah,Jonah,Micah,Nahum,Habakkuk,Zephaniah,Haggai,Zechariah,Malachi,Matthew,Mark,Luke,John,Acts,Romans,1 Corinthians,2 Corinthians,Galatians,Ephesians,Philippians,Colossians,1 Thessalonians,2 Thessalonians,1 Timothy,2 Timothy,Titus,Philemon,Hebrews,James,1 Peter,2 Peter,1 John,2 John,3 John,Jude,Revelation".split(",");
const clean = (v) => String(v || "").replace(/[^\x21-\x7E]/g, "");
const API = clean(process.env.PIPER_API_URL).replace(/\/+$/, "");
const KEY = clean(process.env.PIPER_API_KEY);
if (!API || !KEY) throw new Error("Add the PIPER_API_URL and PIPER_API_KEY repository secrets");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ff = (args) => execFileSync("ffmpeg", ["-loglevel", "error", ...args]);
const seconds = (f) => parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());

function splitText(text, max = 700) {
  const sentences = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [text];
  const pieces = []; let cur = "";
  const push = () => { if (cur.trim()) pieces.push(cur.trim()); cur = ""; };
  for (let s of sentences) {
    while (s.length > max) { let cut = s.lastIndexOf(" ", max); if (cut < max / 2) cut = max; if (cur) push(); pieces.push(s.slice(0, cut).trim()); s = s.slice(cut); }
    if (cur.length + s.length > max) push();
    cur += s;
  }
  push();
  return pieces.filter(Boolean);
}

async function piper(text) {
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 60000);
      const res = await fetch(`${API}/api/tts`, {
        method: "POST", signal: ctrl.signal,
        headers: { "x-api-key": KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ text, format: "mp3" }),
      }).finally(() => clearTimeout(timer));
      if (!res.ok) throw new Error(`Piper error ${res.status}`);
      if ((res.headers.get("content-type") || "").includes("wav")) throw new Error("Piper sent WAV, not MP3");
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 100) throw new Error("Piper returned empty audio");
      return buf;
    } catch (e) {
      if (attempt === 6) throw e;
      await sleep(1500 * attempt); // the first call after a quiet spell can be slow
    }
  }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

const kjv = JSON.parse(await readFile("public/kjv.json", "utf8")); // [book][chapter][verse]

async function makeChapter(b, c) {
  const dir = resolve("tmp", `${b}-${c}`);
  await mkdir(dir, { recursive: true });
  const items = [`${BOOKS[b]}, chapter ${c + 1}.`, ...kjv[b][c].map((v) => v.replace(/¶/g, "").trim())];
  const wavs = await mapLimit(items, 3, async (text, i) => {
    const parts = [];
    for (const piece of splitText(text)) parts.push(await piper(piece));
    const mp3 = join(dir, `${i}.mp3`), wav = join(dir, `${i}.wav`);
    await writeFile(mp3, Buffer.concat(parts));
    ff(["-y", "-i", mp3, "-ar", "22050", "-ac", "1", wav]);
    return wav;
  });
  const gap = join(dir, "gap.wav");
  ff(["-y", "-f", "lavfi", "-i", "anullsrc=r=22050:cl=mono", "-t", "0.45", gap]);

  let t = 0; const starts = []; const list = [];
  wavs.forEach((w, i) => {
    if (i > 0) starts.push(+t.toFixed(2)); // start time of verse i
    t += seconds(w) + 0.45;
    list.push(`file '${w}'`, `file '${gap}'`);
  });
  await writeFile(join(dir, "list.txt"), list.join("\n"));
  await mkdir(`out/${b}`, { recursive: true });
  const file = `out/${b}/${c + 1}.mp3`;
  ff(["-y", "-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"), "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ac", "1", "-ar", "22050", "-b:a", "32k", file]);
  const bytes = (await readFile(file)).length;
  console.log(`${BOOKS[b]} ${c + 1}: ${Math.round(t)}s, ${Math.round(bytes / 1024)} KB`);
  return { book: b, chapter: c + 1, file: `${b}/${c + 1}.mp3`, seconds: +t.toFixed(1), bytes, starts };
}

const gh = (...args) => execFileSync("gh", args, { stdio: ["ignore", "pipe", "inherit"] }).toString();
const b = Number(process.argv[2]);
if (!(b >= 0 && b < 66)) throw new Error("Give a book number from 0 (Genesis) to 65 (Revelation)");
const tag = `book-${String(b).padStart(2, "0")}`;

try { gh("release", "view", tag); }
catch { gh("release", "create", tag, "--title", BOOKS[b], "--notes", `Computer-generated audio of ${BOOKS[b]} (KJV) for the Lampstand app`, "--latest=false"); }

// Pick up where an earlier run stopped
await mkdir("tmp", { recursive: true });
let chapters = [];
try {
  gh("release", "download", tag, "-p", "manifest.json", "-D", "tmp", "--clobber");
  chapters = JSON.parse(await readFile("tmp/manifest.json", "utf8")).chapters;
} catch { /* first run for this book */ }

const saveManifest = async () => {
  chapters.sort((x, y) => x.chapter - y.chapter);
  await writeFile("tmp/manifest.json", JSON.stringify({ book: b, name: BOOKS[b], chapters }));
  gh("release", "upload", tag, "tmp/manifest.json", "--clobber");
};

const failed = [];
for (let c = 0; c < kjv[b].length; c++) {
  if (chapters.some((x) => x.chapter === c + 1)) continue;
  try {
    const entry = await makeChapter(b, c);
    gh("release", "upload", tag, `out/${entry.file}`, "--clobber");
    chapters.push({ chapter: entry.chapter, file: `${entry.chapter}.mp3`, seconds: entry.seconds, bytes: entry.bytes, starts: entry.starts });
    if (chapters.length % 5 === 0) await saveManifest();
  } catch (e) {
    console.error(`${BOOKS[b]} ${c + 1} failed: ${e.message}`);
    failed.push(c + 1);
  }
}
await saveManifest();
if (failed.length) { console.error(`Chapters to run again: ${failed.join(", ")}`); process.exit(1); }
console.log(`${BOOKS[b]} done: ${chapters.length} chapters`);
