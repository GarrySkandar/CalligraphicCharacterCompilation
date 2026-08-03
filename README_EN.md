# Calligraphic Character Compilation

[中文](README.md) | [English](README_EN.md)

An offline character-compilation tool based on the *Yongle Dadian* Ding-character volumes (卷 11953–11955). It includes curated character crops and prepared PNG ink masters for searching, selecting final glyphs, composing vertical text, and exporting Word documents.

Write your own poem, couplet, or prose, compare multiple historical handwritten forms of each character, choose the forms that fit your work, and assemble them into a complete vertical composition.

![Calligraphic Character Compilation home screen](docs/images/01-首页与单字检索.png)

This repository contains only the Ding-character volumes. Each Chinese character has at most 100 retained crops. Original PDFs, full-page images, annotation images, SVG libraries, and OCR-processing directories are not included.

## Features

- Search a character and compare multiple handwritten forms from the source volumes.
- Select several variants of the same character for different positions in a composition.
- Compose custom poems, couplets, and prose one line at a time.
- Organize saved lines into a complete work and reorder them freely.
- Preview an A4 vertical layout arranged from right to left.
- Export either original-color crops or transparent PNG ink masters to Word.

## Run locally

Node.js 22.13 or later is required.

```powershell
npm ci
npm run build
npm run start -- --hostname 127.0.0.1 --port 3002
```

Open `http://127.0.0.1:3002` in a browser. The first installation creates `node_modules`, and the build creates `dist`; both can be regenerated later.

See the [illustrated English user guide](docs/USER_GUIDE_EN.md) for the complete workflow and final output. The [Chinese guide](docs/本地运行截图说明.md) is also available.

## License

The program source code is released under the [MIT License](LICENSE). Historical image crops, the PNG glyph library, and screenshots derived from those materials are not covered by the MIT License. Read [Data and image rights](DATA_RIGHTS.md) before reuse or redistribution.
