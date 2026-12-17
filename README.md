# Lampstand Audio Bible

A GitHub Actions-powered pipeline for generating chapter-by-chapter **King James Version (KJV)** Bible audio for the Lampstand project.

The pipeline uses **Piper TTS locally on GitHub Actions runners** and FFmpeg to produce compressed MP3 chapters. Generated audio is stored in GitHub Releases, organised by Bible book.

> **Project status (17 December 2026):** The complete KJV audio library has been generated and published. The repository currently contains **66 book releases, 1,189 chapter MP3 files, and a manifest for every book**. This is the audio-generation repository; audio playback has **not** yet been integrated into the Lampstand app.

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

Book indexes start at **0** (Genesis) and end at **65** (Revelation). These indexes match the `BOOKS` array in `scripts/make-audio.mjs`.

| Index | Book | Index | Book |
| ---: | --- | ---: | --- |
| 0 | Genesis | 33 | Nahum |
| 1 | Exodus | 34 | Habakkuk |
| 2 | Leviticus | 35 | Zephaniah |
| 3 | Numbers | 36 | Haggai |
| 4 | Deuteronomy | 37 | Zechariah |
| 5 | Joshua | 38 | Malachi |
| 6 | Judges | 39 | Matthew |
| 7 | Ruth | 40 | Mark |
| 8 | 1 Samuel | 41 | Luke |
| 9 | 2 Samuel | 42 | John |
| 10 | 1 Kings | 43 | Acts |
| 11 | 2 Kings | 44 | Romans |
| 12 | 1 Chronicles | 45 | 1 Corinthians |
| 13 | 2 Chronicles | 46 | 2 Corinthians |
| 14 | Ezra | 47 | Galatians |
| 15 | Nehemiah | 48 | Ephesians |
| 16 | Esther | 49 | Philippians |
| 17 | Job | 50 | Colossians |
| 18 | Psalms | 51 | 1 Thessalonians |
| 19 | Proverbs | 52 | 2 Thessalonians |
| 20 | Ecclesiastes | 53 | 1 Timothy |
| 21 | Song of Solomon | 54 | 2 Timothy |
| 22 | Isaiah | 55 | Titus |
| 23 | Jeremiah | 56 | Philemon |
| 24 | Lamentations | 57 | Hebrews |
| 25 | Ezekiel | 58 | James |
| 26 | Daniel | 59 | 1 Peter |
| 27 | Hosea | 60 | 2 Peter |
| 28 | Joel | 61 | 1 John |
| 29 | Amos | 62 | 2 John |
| 30 | Obadiah | 63 | 3 John |
| 31 | Jonah | 64 | Jude |
| 32 | Micah | 65 | Revelation |

### Recommended first test

For a small test, select one book and one chapter, enable **Test run**, and run the workflow. For example:

- Books: `5` (Joshua)
- Chapters: `1`
- Test run: `true`

When it succeeds, open the run's **Artifacts** section and download `audio-test-5`. Listen to the MP3 before starting a larger batch.

For a normal generation run, turn **Test run** off. The workflow publishes to GitHub Releases. Since the complete library is already published, use selective book or chapter runs for corrections or regeneration rather than rerunning `all` unnecessarily.

## Published audio library status

The current release audit found all 66 expected book releases, from Genesis (`book-00`) through Revelation (`book-65`). Together, these releases contain **1,189 chapter MP3 files** and **66 `manifest.json` files**. The chapter count matches the standard 66-book KJV chapter structure.

- [Browse all book releases](https://github.com/Great2008/lampstand-audio/releases)
- [View the latest successful workflow run](https://github.com/Great2008/lampstand-audio/actions/runs/49996363840)
- [Open the audio-generation workflow](https://github.com/Great2008/lampstand-audio/actions/workflows/audio.yml)

This inventory describes the published release assets. It does not by itself certify every recording's pronunciation, completeness at the verse level, audio quality, or redistribution rights. Run the integrity and listening checks described below before treating the library as production-ready.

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
- Workflow book-job concurrency: up to 4 jobs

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
- Audio generation and Lampstand app integration are separate steps; publishing these releases does not add playback to the app.
- Before public distribution, verify the KJV source terms and the current Piper voice/model licence for the intended use.
