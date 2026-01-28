# Chess PGN Extractor — Chrome Extension

Extract PGN from online chess courses. Download raw PGN files or import directly into Lichess studies. Supports all variations, multiple chapters, and custom board orientation.

If you prefer to train your opening lines on platforms like [Disco Chess](https://www.discochess.com/), [ChessTempo](https://chesstempo.com/) or [Chessbase](https://www.chessbase.com/), you can use this tool to download the PGN of the chess courses you've purchased on certain platforms and study them wherever you want.

## Features

- **Extract chess course PGN** — Scans course pages, detects chapters, and extracts all variations into a merged PGN move tree
- **Download raw PGN files** — Save extracted chapters as a standard `.pgn` file, compatible with any chess software
- **Import to Lichess studies** — Import chapters directly into an existing Lichess study with one click
- **Board orientation** — Choose white or black orientation for all exported chapters
- **Selective extraction** — Pick which chapters to extract using checkboxes
- **Rate-limit friendly** — Chapters are fetched in random order with random delays to avoid triggering rate limits

## Installation

Since this extension is not published on the Chrome Web Store, you need to load it manually in developer mode.

### Step 1: Download the extension

Download or clone this repository to a folder on your computer. For example, you might save it to `Downloads/pgn-extractor-chrome-extension`.

If you downloaded a `.zip` file, extract it first.

### Step 2: Open Chrome Extensions page

1. Open Google Chrome
2. Click the three-dot menu in the top-right corner
3. Go to **Extensions** > **Manage Extensions**
4. Or type `chrome://extensions` in the address bar and press Enter

### Step 3: Enable Developer Mode

In the top-right corner of the Extensions page, toggle the **Developer mode** switch to **ON**.

### Step 4: Load the extension

1. Click the **Load unpacked** button that appears in the top-left area
2. Navigate to the folder where you saved the extension files
3. Select the folder (the one containing `manifest.json`) and click **Select Folder** / **Open**

The extension icon should now appear in your Chrome toolbar. If you don't see it, click the puzzle piece icon in the toolbar and pin **PGN Extractor**.

### Updating the extension

If you download a newer version:

1. Replace the files in the extension folder with the new ones
2. Go to `chrome://extensions`
3. Click the reload icon on the PGN Extractor card

## Usage

### Sign in to Lichess

1. Click the extension icon in the toolbar
2. Click **Sign in with Lichess**
3. Authorize the extension when prompted on Lichess

This grants the extension permission to read your studies list and import PGN into studies. Your token is stored locally and never shared.

> **Note:** If you previously signed in with an older version of the extension, you may need to sign out and sign back in to grant the updated permissions.

### Extract chapters

1. Navigate to a course page in your browser
2. Click the extension icon
3. The extension will detect the course and list all chapters
4. Use the checkboxes to select which chapters to extract (all are selected by default)
5. Choose your preferred **board orientation** (white or black)
6. Click **Scan** to begin extraction

Extraction visits each chapter page to read the variations. This takes some time because of intentional delays between page loads. You can see progress in the popup. Do not close the popup or navigate away during extraction.

### Download PGN

After extraction completes, click **Download PGN** to save all chapters as a single `.pgn` file. Each chapter becomes a separate game in the file, named after the chapter title.

### Import to Lichess

1. After extraction, click **Import to Lichess**
2. The extension loads your Lichess studies — select one from the dropdown
3. Click **Import**
4. A link to the study appears when the import is complete

Each extracted chapter is imported as a separate chapter in the study, preserving the original chapter names and order.

## Development

### Prerequisites

- [Node.js](https://nodejs.org/) (for running tests)

### Install dependencies

```
npm install
```

### Run tests

```
npm test
```

### Project structure

| File | Description |
|------|-------------|
| `manifest.json` | Chrome extension manifest (Manifest V3) |
| `background.js` | Service worker — handles OAuth, extraction orchestration, Lichess API calls |
| `content.js` | Content script — parses course pages and extracts variations from the DOM |
| `popup.html` | Extension popup UI |
| `popup.js` | Popup logic — user interactions, download, import |
| `pgn.js` | PGN utilities — move parsing, variation tree merging, PGN formatting |
| `pgn.test.js` | Tests for PGN utilities |

## Permissions

The extension requests the following permissions:

- **`identity`** — To handle the Lichess OAuth sign-in flow
- **`storage`** — To store the Lichess access token locally
- **`tabs`** — To navigate between chapter pages during extraction
- **`host_permissions` (lichess.org)** — To communicate with the Lichess API

The Lichess OAuth token is granted with `study:read` (to list your studies) and `study:write` (to import PGN) scopes.

## License

MIT
