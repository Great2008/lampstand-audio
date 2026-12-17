# Lampstand Audio Bible

A GitHub Actions-powered pipeline for generating chapter-by-chapter **King James Version (KJV)** Bible audio for the Lampstand project.

The pipeline uses **Piper TTS locally on GitHub Actions runners** and FFmpeg to produce compressed MP3 chapters. Generated audio is stored in GitHub Releases, organised by Bible book.

> **Project status:** The local Piper workflow has passed a one-chapter test for Deuteronomy (book index `5`). The complete 66-book audio library is still being generated and verified. This repository is the audio-generation project; it does not mean audio playback has already been integrated into the Lampstand app.

## How it works

1. GitHub Actions downloads the KJV source JSON at build time.
2. The workflow installs Python and Piper TTS (`piper-tts==1.9.2`).
3. It downloads the `en_GB-alan-medium` Piper voice model and its configuration.
4. Piper synthesizes the chapter heading and each verse into WAV audio.
5. FFmpeg joins the segments, inserts short pauses, normalizes loudness, and encodes an MP3.
6. In a normal run, chapter MP3s and a chapter manifest are uploaded to that book's GitHub Release.
7. In test mode, output files are uploaded as a downloadable GitHub Actions artifact instead; releases are not changed.

## Generate audio

Open **[Actions → Make audio](https://github.com/Great2008/lampstand-audio/actions/workflows/audio.yml)**, select **Run workflow**, and provide the inputs below.

| Input | Description | Example |
| --- | --- | --- |
| Books | `all`, a single book index, a comma-separated list, or ascending ranges | `5`, `0-4,18,42`, `all` |
| Chapters | Optional chapter list/range for one selected book | `1`, `1-5,23` |
| Test run | Generate downloadable files without publishing to releases | `true` |

### Book indexes

Book indexes start at **0** (Genesis) and end at **65** (Revelation).

| Index | Book | Index | Book |
| ---: | --- | ---: | --- |
| 0 | Genesis | 33 | Micah |
| 1 | Exodus | 34 | Nahum |
| 2 | Leviticus | 35 | Habakkuk |
| 3 | Numbers | 36 | Zephaniah |
| 4 | Deuteronomy | 37 | Haggai |
| 5 | Joshua | 38 | Zechariah |
| 6 | Judges | 39 | Malachi |
| 7 | Ruth | 40 | Matthew |
| 8 | 1 Samuel | 41 | Mark |
| 9 | 2 Samuel | 42 | Luke |
| 10 | 1 Kings | 43 | John |
| 11 | 2 Kings | 44 | Acts |
| 12 | 1 Chronicles | 45 | Romans |
| 13 | 2 Chronicles | 46 | 1 Corinthians |
| 14 | Ezra | 47 | 2 Corinthians |
| 15 | Nehemiah | 48 | Galatians |
| 16 | Esther | 49 | Ephesians |
| 17 | Job | 50 | Philippians |
| 18 | Psalms | 51 | Colossians |
| 19 | Proverbs | 52 | 1 Thessalonians |
| 20 | Ecclesiastes | 53 | 2 Thessalonians |
| 21 | Song of Solomon | 54 | 1 Timothy |
| 22 | Isaiah | 55 | 2 Timothy |
| 23 | Jeremiah | 56 | Titus |
| 24 | Lamentations | 57 | Philemon |
| 25 | Ezekiel | 58 | Hebrews |
| 26 | Daniel | 59 | James |
| 27 | Hosea | 60 | 1 Peter |
| 28 | Joel | 61 | 2 Peter |
| 29 | Amos | 62 | 1 John |
| 30 | Obadiah | 63 | 2 John |
| 31 | Jonah | 64 | 3 John |
| 32 | **Jonah** | 65 | Revelation |

**Correction note:** The canonical index mapping used by the script is the 66-book order in `scripts/make-audio.mjs`. Use that script as the source of truth if a displayed index table is ever changed.

### Recommended first test

For a small test, select one book and one chapter, enable **Test run**, and run the workflow. For example:

- Books: `5` (Joshua)
- Chapters: `1`
- Test run: `true`

When it succeeds, open the run's **Artifacts** section and download `audio-test-5`. Listen to the MP3 before starting a larger batch.

For a normal generation run, turn **Test run** off. The workflow publishes to GitHub Releases.

## Output and release structure

Each book has its own release tag:

- `book-00` — Genesis
- `book-01` — Exodus
- `book-18` — Psalms
- `book-65` — Revelation

A book release contains chapter MP3 files named `1.mp3`, `2.mp3`, and so on, plus `manifest.json`.

The manifest records the book, chapter number, audio filename, duration, file size, and verse start timestamps. Verse timestamps are measured in seconds from the beginning of the chapter audio.

## Resuming generation

Normal runs read the existing release manifest and skip chapters already recorded there. If a run is interrupted, run the same book selection again to continue missing chapters.

The manifest is checkpointed after every five newly completed chapters and at the end of the run. If a run stops before the next checkpoint, some recently uploaded chapters may be synthesized and uploaded again on the next run. Uploading uses `--clobber` for matching filenames; unrelated release assets are not intentionally removed.

## Audio processing

- Voice: Piper `en_GB-alan-medium`
- Piper package: `piper-tts==1.9.2`
- Output: MP3
- Channels: mono
- Sample rate: 22,050 Hz
- Bitrate: 32 kbit/s
- Loudness processing: FFmpeg `loudnorm`
- Pause between synthesized segments: 0.45 seconds
- Chapter synthesis concurrency: up to 3 segments
- Workflow book-job concurrency: up to 2 jobs

The workflow has a 330-minute job timeout. Actual generation time depends on book length and GitHub-hosted runner performance.

## Repository layout

```text
.
├── .github/
│   └── workflows/
│       └── audio.yml       # Manual generation workflow
├── scripts/
│   ├── fetch-bible.mjs     # Fetches and cleans KJV source data
│   └── make-audio.mjs      # Synthesizes and publishes one book
└── README.md
```

Temporary Bible data, voice files, WAV segments, and generated MP3s are created during the workflow; they are not committed to the repository.

## Important notes

- The source text is fetched from the KJV JSON repository configured in `scripts/fetch-bible.mjs`. Verify the source and its terms before redistribution.
- Check the Piper voice model's current licence and permitted uses before distributing generated recordings. The fact that a model can be downloaded does not by itself grant redistribution or commercial-use rights.
- Keep test runs enabled while validating changes to Piper, the voice, or audio processing.
- Audio generation and the future Lampstand app integration are separate steps.
