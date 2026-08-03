export type ArticleGlyph = {
  char: string;
  glyphId: string;
  image: string;
};

export type SavedSentence = {
  id: string;
  text: string;
  glyphs: ArticleGlyph[];
};

export type ArticleSettings = {
  title: string;
  cellMm: number;
};

export type ArticleColumn = {
  sentenceId: string;
  glyphs: ArticleGlyph[];
};

export type ArticlePage = {
  columns: ArticleColumn[];
};

const PAGE_MM = { width: 210, height: 297 };
const MARGIN_MM = 18;
const EXPORT_SCALE = 6;
const MM_TO_TWIPS = 56.6929133858;
const MM_TO_PX = 3.7795275591;

type DocxImageType = "jpg" | "png" | "gif" | "bmp";

type RegularDocxGlyphImage = {
  data: ArrayBuffer;
  type: DocxImageType;
  width: number;
  height: number;
};

type SvgDocxGlyphImage = {
  data: ArrayBuffer;
  type: "svg";
  fallback: { data: ArrayBuffer; type: DocxImageType };
  width: number;
  height: number;
};

export type DocxGlyphImage = RegularDocxGlyphImage | SvgDocxGlyphImage;

export function articleGeometry(cellMm: number) {
  const safeCell = Math.max(12, Math.min(24, cellMm));
  return {
    cellMm: safeCell,
    rows: Math.max(1, Math.floor((PAGE_MM.height - MARGIN_MM * 2) / safeCell)),
    columns: Math.max(1, Math.floor((PAGE_MM.width - MARGIN_MM * 2) / safeCell)),
    marginMm: MARGIN_MM,
    pageWidthMm: PAGE_MM.width,
    pageHeightMm: PAGE_MM.height,
  };
}

export function paginateArticle(sentences: SavedSentence[], cellMm: number): ArticlePage[] {
  const { rows, columns } = articleGeometry(cellMm);
  const articleColumns: ArticleColumn[] = [];
  sentences.forEach(sentence => {
    for (let start = 0; start < sentence.glyphs.length; start += rows) {
      articleColumns.push({ sentenceId: sentence.id, glyphs: sentence.glyphs.slice(start, start + rows) });
    }
  });
  const pages: ArticlePage[] = [];
  for (let start = 0; start < articleColumns.length; start += columns) {
    pages.push({ columns: articleColumns.slice(start, start + columns) });
  }
  return pages;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`无法读取切片图片：${src}`));
    image.src = src;
  });
}

function drawContained(context: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, size: number) {
  const padding = size * 0.06;
  const max = size - padding * 2;
  const ratio = Math.min(max / image.naturalWidth, max / image.naturalHeight);
  const width = image.naturalWidth * ratio;
  const height = image.naturalHeight * ratio;
  context.drawImage(image, x + (size - width) / 2, y + (size - height) / 2, width, height);
}

async function renderPage(page: ArticlePage, cellMm: number) {
  const geometry = articleGeometry(cellMm);
  const width = PAGE_MM.width * EXPORT_SCALE;
  const height = PAGE_MM.height * EXPORT_SCALE;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("浏览器无法创建排版画布");
  context.fillStyle = "#fffdf7";
  context.fillRect(0, 0, width, height);
  const cell = geometry.cellMm * EXPORT_SCALE;
  const margin = geometry.marginMm * EXPORT_SCALE;
  const images = new Map<string, HTMLImageElement>();
  const uniqueImages = [...new Set(page.columns.flatMap(column => column.glyphs.map(glyph => glyph.image)))];
  await Promise.all(uniqueImages.map(async src => images.set(src, await loadImage(src))));
  page.columns.forEach((column, columnIndex) => {
    const x = width - margin - cell * (columnIndex + 1);
    column.glyphs.forEach((glyph, rowIndex) => {
      const image = images.get(glyph.image);
      if (image) drawContained(context, image, x, margin + rowIndex * cell, cell);
    });
  });
  return canvas;
}

export async function renderArticleCanvases(sentences: SavedSentence[], settings: ArticleSettings) {
  const pages = paginateArticle(sentences, settings.cellMm);
  if (!pages.length) throw new Error("请先保存至少一句集字内容");
  const canvases: HTMLCanvasElement[] = [];
  for (const page of pages) canvases.push(await renderPage(page, settings.cellMm));
  return canvases;
}

function safeFileName(title: string) {
  return (title.trim() || "永乐大典集字文章").replace(/[\\/:*?"<>|]/g, "-").slice(0, 60);
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportArticlePdf(sentences: SavedSentence[], settings: ArticleSettings) {
  downloadBlob(await createArticlePdfBlob(sentences, settings), `${safeFileName(settings.title)}.pdf`);
}

export async function createArticlePdfBlob(sentences: SavedSentence[], settings: ArticleSettings) {
  const [{ jsPDF }, canvases] = await Promise.all([import("jspdf"), renderArticleCanvases(sentences, settings)]);
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  canvases.forEach((canvas, index) => {
    if (index) pdf.addPage("a4", "portrait");
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.94), "JPEG", 0, 0, PAGE_MM.width, PAGE_MM.height, undefined, "FAST");
  });
  return pdf.output("blob");
}

export async function exportArticleDocx(sentences: SavedSentence[], settings: ArticleSettings) {
  downloadBlob(await createArticleDocxBlob(sentences, settings), `${safeFileName(settings.title)}.docx`);
}

export async function exportArticleSvgDocx(sentences: SavedSentence[], settings: ArticleSettings, svgSources: Record<string,string>) {
  downloadBlob(await createArticleSvgDocxBlob(sentences, settings, svgSources), `${safeFileName(settings.title)}-SVG字库.docx`);
}

export async function createArticleDocxBlob(sentences: SavedSentence[], settings: ArticleSettings) {
  const pages = paginateArticle(sentences, settings.cellMm);
  if (!pages.length) throw new Error("请先保存至少一句集字内容。");
  const docx = await import("docx");
  const uniqueImageSources = [...new Set(pages.flatMap(page => page.columns.flatMap(column => column.glyphs.map(glyph => glyph.image))))];
  const imageEntries = await Promise.all(uniqueImageSources.map(async source => [source, await loadDocxGlyphImage(source)] as const));
  const images = new Map(imageEntries);
  const documentFile = buildArticleDocxDocument(docx, pages, images, settings);
  return docx.Packer.toBlob(documentFile);
}

export async function createArticleSvgDocxBlob(sentences: SavedSentence[], settings: ArticleSettings, svgSources: Record<string,string>) {
  const pages = paginateArticle(sentences, settings.cellMm);
  if (!pages.length) throw new Error("请先保存至少一句集字内容。");
  const docx = await import("docx");
  const uniqueGlyphs = new Map<string, ArticleGlyph>();
  pages.forEach(page => page.columns.forEach(column => column.glyphs.forEach(glyph => uniqueGlyphs.set(glyph.glyphId, glyph))));
  const imageEntries = await Promise.all([...uniqueGlyphs.values()].map(async glyph => {
    const svgSource = svgSources[glyph.glyphId];
    if (!svgSource) throw new Error(`SVG字库缺少“${glyph.char}”（${glyph.glyphId}）。`);
    return [glyph.image, await loadSvgDocxGlyphImage(svgSource, glyph.image)] as const;
  }));
  const images = new Map(imageEntries);
  const documentFile = buildArticleDocxDocument(docx, pages, images, settings);
  return docx.Packer.toBlob(documentFile);
}

export function buildArticleDocxDocument(
  docx: typeof import("docx"),
  pages: ArticlePage[],
  images: Map<string, DocxGlyphImage>,
  settings: ArticleSettings,
) {
  const geometry = articleGeometry(settings.cellMm);
  const cellTwips = Math.round(geometry.cellMm * MM_TO_TWIPS);
  const imageMaxPx = Math.max(1, Math.round(geometry.cellMm * MM_TO_PX * 0.88));
  const noBorders = {
    top: { style: docx.BorderStyle.NONE, size: 0, color: "FFFFFF" },
    bottom: { style: docx.BorderStyle.NONE, size: 0, color: "FFFFFF" },
    left: { style: docx.BorderStyle.NONE, size: 0, color: "FFFFFF" },
    right: { style: docx.BorderStyle.NONE, size: 0, color: "FFFFFF" },
    insideHorizontal: { style: docx.BorderStyle.NONE, size: 0, color: "FFFFFF" },
    insideVertical: { style: docx.BorderStyle.NONE, size: 0, color: "FFFFFF" },
  };
  const sections = pages.map(page => {
    // Word tables are stored from left to right. Reversing the columns keeps
    // the first sentence column at the right edge, matching the web preview.
    const columns = [...page.columns].reverse();
    const rowCount = Math.max(1, ...columns.map(column => column.glyphs.length));
    const rows = Array.from({ length: rowCount }, (_, rowIndex) => new docx.TableRow({
      cantSplit: true,
      height: { value: cellTwips, rule: docx.HeightRule.ATLEAST },
      children: columns.map(column => {
        const glyph = column.glyphs[rowIndex];
        const image = glyph ? images.get(glyph.image) : undefined;
        const imageOptions = image ? {
          data: image.data,
          type: image.type,
          ...(image.type === "svg" ? { fallback: image.fallback } : {}),
          transformation: containedImageSize(image, imageMaxPx),
          altText: {
            name: `集字-${glyph.char}-${glyph.glyphId}`,
            title: `汉字“${glyph.char}”的切片`,
            description: `汉字“${glyph.char}”，切片编号 ${glyph.glyphId}`,
          },
        } as import("docx").IImageOptions : null;
        const children = imageOptions ? [new docx.ImageRun(imageOptions)] : [];
        return new docx.TableCell({
          width: { size: cellTwips, type: docx.WidthType.DXA },
          verticalAlign: docx.VerticalAlign.CENTER,
          margins: { top: 0, right: 0, bottom: 0, left: 0 },
          borders: {
            top: noBorders.top,
            bottom: noBorders.bottom,
            left: noBorders.left,
            right: noBorders.right,
          },
          children: [new docx.Paragraph({
            alignment: docx.AlignmentType.CENTER,
            spacing: { before: 0, after: 0, line: 1 },
            children,
          })],
        });
      }),
    }));
    const tableWidth = cellTwips * columns.length;
    return {
    properties: {
      page: {
        size: { width: 11906, height: 16838 },
        margin: {
          top: Math.round(MARGIN_MM * MM_TO_TWIPS),
          right: Math.round(MARGIN_MM * MM_TO_TWIPS),
          bottom: Math.round(MARGIN_MM * MM_TO_TWIPS),
          left: Math.round(MARGIN_MM * MM_TO_TWIPS),
          header: 0,
          footer: 0,
          gutter: 0,
        },
      },
    },
    children: [new docx.Table({
      rows,
      width: { size: tableWidth, type: docx.WidthType.DXA },
      columnWidths: columns.map(() => cellTwips),
      layout: docx.TableLayoutType.FIXED,
      alignment: docx.AlignmentType.RIGHT,
      borders: noBorders,
      margins: { top: 0, right: 0, bottom: 0, left: 0 },
    })],
  };
  });
  return new docx.Document({ sections });
}

function containedImageSize(image: DocxGlyphImage, maxPx: number) {
  const ratio = Math.min(maxPx / image.width, maxPx / image.height);
  return {
    width: Math.max(1, Math.round(image.width * ratio)),
    height: Math.max(1, Math.round(image.height * ratio)),
  };
}

async function loadDocxGlyphImage(source: string): Promise<DocxGlyphImage> {
  const [response, image] = await Promise.all([fetch(source), loadImage(source)]);
  if (!response.ok) throw new Error(`无法读取切片图片：${source}`);
  const contentType = response.headers.get("content-type")?.toLowerCase() || "";
  const extension = source.split("?")[0].split(".").pop()?.toLowerCase();
  const type: DocxImageType = contentType.includes("png") || extension === "png"
    ? "png"
    : contentType.includes("gif") || extension === "gif"
      ? "gif"
      : contentType.includes("bmp") || extension === "bmp"
        ? "bmp"
        : "jpg";
  return {
    data: await response.arrayBuffer(),
    type,
    width: image.naturalWidth,
    height: image.naturalHeight,
  };
}

async function loadSvgDocxGlyphImage(svgSource: string, fallbackSource: string): Promise<DocxGlyphImage> {
  const [svgResponse, fallbackResponse, fallbackImage] = await Promise.all([
    fetch(svgSource, { cache: "no-store" }),
    fetch(fallbackSource),
    loadImage(fallbackSource),
  ]);
  if (!svgResponse.ok) throw new Error(`无法读取SVG字形：${svgSource}`);
  if (!fallbackResponse.ok) throw new Error(`无法读取SVG回退切片：${fallbackSource}`);
  const contentType = fallbackResponse.headers.get("content-type")?.toLowerCase() || "";
  const extension = fallbackSource.split("?")[0].split(".").pop()?.toLowerCase();
  const fallbackType: DocxImageType = contentType.includes("png") || extension === "png"
    ? "png"
    : contentType.includes("gif") || extension === "gif"
      ? "gif"
      : contentType.includes("bmp") || extension === "bmp"
        ? "bmp"
        : "jpg";
  return {
    data: await svgResponse.arrayBuffer(),
    type: "svg",
    fallback: { data: await fallbackResponse.arrayBuffer(), type: fallbackType },
    width: fallbackImage.naturalWidth,
    height: fallbackImage.naturalHeight,
  };
}
