# Calligraphic Character Compilation: Illustrated User Guide

[中文](本地运行截图说明.md) | [English](USER_GUIDE_EN.md)

Calligraphic Character Compilation is an offline tool for creating poems, couplets, and prose with historical handwritten characters. Enter your own text, choose a suitable handwritten form for every character, save each line, and assemble the lines into a vertical composition that can be exported to Word.

The current open-source package contains only the *Yongle Dadian* Ding-character volumes (卷 11953–11955). It keeps at most 100 source crops for each character and includes prepared PNG ink masters. Original PDFs, full-page images, annotation images, SVG libraries, and OCR-processing directories are excluded.

## 1. Start the application

Install Node.js 22.13 or later. Open PowerShell in the `V02Git` directory and run:

```powershell
npm ci
npm run build
npm run start -- --hostname 127.0.0.1 --port 3002
```

Keep the PowerShell window open and visit `http://127.0.0.1:3002` in a browser. The first installation creates `node_modules`; the build creates `dist`, so local disk usage temporarily increases.

## 2. Understand the workspace

The application has three workspaces:

- **Screening**: search characters, compare historical forms, and add suitable glyphs to the finalized library.
- **Finalization**: use finalized glyphs to compose and save individual lines.
- **Article composition**: combine saved lines into a poem, couplet, or prose work, adjust order and size, preview the vertical page, and export Word files.

![Home screen and single-character search](images/01-首页与单字检索.png)

## 3. Enter your poem, couplet, or prose

Open the Screening workspace, choose the sentence-composition mode, and enter a line of your own writing. This guide uses two sample lines:

```text
天高地厚
山高水深
```

The application separates the line into Chinese characters. Each position receives a default form and shows other candidates found in the historical source.

![Enter a line and compare character forms](images/02-输入诗词逐字选形.png)

Recommended workflows:

- **Poem**: enter and save one poetic line at a time, then arrange all lines in reading order.
- **Couplet**: save the upper and lower lines separately, then place them in the correct order in the article workspace.
- **Prose**: work sentence by sentence or in short sections, then combine and reorder the saved content.

## 4. Select historical handwritten forms

The candidates are real handwritten crops from the Ding-character volumes. Compare structure, stroke weight, ink tone, and overall style. Click **Select glyph** on a suitable card to add it to the finalized library.

You may select more than one form of the same character. Later, when the same character appears several times, each position can use a different variant.

## 5. Finalize and save each line

Open the Finalization workspace and enter the line again. The application fills each position with a glyph from the finalized library. Click another candidate to replace the current form.

When the line is ready, click **Save current sentence and continue**. The input clears so that the next line can be prepared immediately.

![Finalize character choices and save a line](images/03-定稿页组合句子.png)

If the interface reports that a character is missing from the finalized library, return to Screening, search for that character, and select at least one usable form.

## 6. Assemble the complete work

Open the Article Composition workspace. Saved lines appear in the sentence library. You can select individual lines or add all of them, move lines up or down, remove a line from the current work without deleting it from the library, name the work, and select small, medium, or large character sizing.

![Sentence library, ordering, and export controls](images/04-句子库与文章编排.png)

## 7. Preview and export the final result

The A4 preview uses traditional vertical layout from right to left. Check glyph consistency, line order, and character size before export.

![Final A4 vertical composition](images/05-集字文章最终效果.png)

- **Export original Word** uses the original-color crops and preserves the scanned-paper appearance.
- **Export PNG Word** uses transparent PNG ink masters for easier background and layout editing. Missing PNG masters may be generated automatically, which can increase disk usage.

Each Chinese character remains an individually adjustable image inside the Word document, making it suitable for posters, bookmarks, couplets, poetry sheets, and other layouts.

## 8. Local data and shutdown

Glyph selections, saved lines, article order, and layout settings are stored in the current browser. They are not automatically synchronized to another browser or device.

Press `Ctrl+C` in PowerShell to stop the service. Generated `node_modules`, `dist`, and `.wrangler` directories can be removed after shutdown and recreated later.
