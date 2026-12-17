// Makes one book of audio with Piper (run on this computer) and uploads it to a GitHub release.
// Usage: node scripts/make-audio.mjs <book 0-65> [chapters, like 1-5,23]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { execFileSync, spawn } from "node:child_process";
import { join, resolve } from "node:path";

const BOOKS = "Genesis,Exodus,Leviticus,Numbers,Deuteronomy,Joshua,Judges,Ruth,1 Samuel,2 Samuel,1 Kings,2 Kings,1 Chronicles,2 Chronicles,Ezra,Nehemiah,Esther,Job,Psalms,Proverbs,Ecclesiastes,Song of Solomon,Isaiah,Jeremiah,Lamentations,Ezekiel,Daniel,Hosea,Joel,Amos,Obadiah,Jonah,Micah,Nahum,Habakkuk,Zephaniah,Haggai,Zechariah,Malachi,Matthew,Mark,Luke,John,Acts,Romans,1 Corinthians,2 Corinthians,Galatians,Ephesians,Philippians,Colossians,1 Thessalonians,2 Thessalonians,1 Timothy,2 Timothy,Titus,Philemon,Hebrews,James,1 Peter,2 Peter,1 John,2 John,3 John,Jude,Revelation".split(",");
const PIPER = process.env.PIPER_BIN || "piper";
const MODEL = resolve(process.env.PIPER_MODEL || "voice/en_GB-alan-medium.onnx");
const TEST = process.env.TEST === "1";

const ff = (args) => execFileSync("ffmpeg", ["-loglevel", "error", ...args]);
const seconds = (f) => parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());
const gh = (...args) => execFileSync("gh", args, { stdio: ["ignore", "pipe", "inherit"] }).toString();

function speak(text, wav) {
  return new Promise((ok, fail) => {
    const p = spawn(PIPER, ["--model", MODEL, "--output_file", wav], { stdio: ["pipe", "ignore", "inherit"] });
    p.on("error", fail);
    p.on("close", (code) => (code === 0 ? ok() : fail(new Error(`Piper stopped with code ${code}`))));
    p.stdin.end(text.replace(/\s+/g, " ").trim() + "\n");
  });
}
async function synth(text, wav) {
  for (let attempt = 1; ; attempt++) {
    try { return await speak(text, wav); } catch (e) { if (attempt === 3) throw e; }
  }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

const b = Number(process.argv[2]);
if (!(b >= 0 && b < 66)) throw new Error("Give a book number from 0 (Genesis) to 65 (Revelation)");
const kjv = JSON.parse(await readFile("public/kjv.json", "utf8")); // [book][chapter][verse]

async function makeChapter(c) {
  const dir = resolve("tmp", `${b}-${c}`);
  await mkdir(dir, { recursive: true });
  const items = [`${BOOKS[b]}, chapter ${c + 1}.`, ...kjv[b][c].map((v) => v.replace(/¶/g, "").trim())];
  const wavs = await mapLimit(items, 3, async (text, i) => {
    const wav = join(dir, `${i}.wav`);
    await synth(text, wav);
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
  return { chapter: c + 1, file: `${c + 1}.mp3`, seconds: +t.toFixed(1), bytes, starts, path: file };
}

// Which chapters to make: all, or a list such as "1-5,23"
let wanted = kjv[b].map((_, c) => c);
if (process.argv[3]) {
  wanted = [];
  for (const part of process.argv[3].split(",")) {
    const [from, to] = part.split("-").map(Number);
    for (let n = from; n <= (to ?? from); n++) if (kjv[b][n - 1]) wanted.push(n - 1);
  }
}

// A test run only makes files for you to download; it never touches the releases
if (TEST) {
  for (const c of wanted) await makeChapter(c);
  process.exit(0);
}

const tag = `book-${String(b).padStart(2, "0")}`;
try { gh("release", "view", tag); }
catch { gh("release", "create", tag, "--title", BOOKS[b], "--notes", `Computer-generated audio of ${BOOKS[b]} (KJV) for the Lampstand app`, "--latest=false"); }

// Pick up where an earlier run stopped
await mkdir("tmp", { recursive: true });
let chapters = [];
const assets = JSON.parse(gh("release", "view", tag, "--json", "assets")).assets;
if (assets.some((a) => a.name === "manifest.json")) {
  gh("release", "download", tag, "-p", "manifest.json", "-D", "tmp", "--clobber");
  chapters = JSON.parse(await readFile("tmp/manifest.json", "utf8")).chapters;
}

const saveManifest = async () => {
  chapters.sort((x, y) => x.chapter - y.chapter);
  await writeFile("tmp/manifest.json", JSON.stringify({ book: b, name: BOOKS[b], chapters }));
  gh("release", "upload", tag, "tmp/manifest.json", "--clobber");
};

const failed = [];
for (const c of wanted) {
  if (chapters.some((x) => x.chapter === c + 1)) continue;
  try {
    const entry = await makeChapter(c);
    gh("release", "upload", tag, entry.path, "--clobber");
    chapters.push({ chapter: entry.chapter, file: entry.file, seconds: entry.seconds, bytes: entry.bytes, starts: entry.starts });
    if (chapters.length % 5 === 0) await saveManifest();
  } catch (e) {
    console.error(`${BOOKS[b]} ${c + 1} failed: ${e.message}`);
    failed.push(c + 1);
  }
}
await saveManifest();
if (failed.length) { console.error(`Chapters to run again: ${failed.join(", ")}`); process.exit(1); }
console.log(`${BOOKS[b]} done: ${chapters.length} chapters`);
