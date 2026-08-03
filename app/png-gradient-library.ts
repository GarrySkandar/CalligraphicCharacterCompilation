import type { SavedSentence } from "./article-export";

export type PngSvgLibraryEntry = {
  glyphId: string;
  char: string;
  sourceImage: string;
  png: {
    source: string;
    inkRgba: string;
    width: number;
    height: number;
    mode: "RGBA";
  };
  svg?: {
    master: string;
    simplified: string;
    fallback: string;
    metadata: string;
    sourcePng: string;
    viewBox: number[];
  };
  generatedAt: string;
  generatorVersion: string;
  qualityStatus: string;
};

export type PngSvgLibraryManifest = {
  schemaVersion: number;
  generatorVersion: string;
  updatedAt: string | null;
  glyphCount: number;
  pngStandard: {
    width: number;
    height: number;
    mode: string;
    background: string;
    master: boolean;
  };
  svgStandard: {
    viewBox: number[];
    source: string;
    rendering: string;
  };
  glyphs: Record<string, PngSvgLibraryEntry>;
};

export type GenerateAssetsResponse = {
  requested: number;
  ready: number;
  generated: number;
  reused: number;
  entries: Array<PngSvgLibraryEntry & { generated?: boolean; generatedAssets?: string[] }>;
  excluded: Array<{ glyphId: string; reason: string }>;
  errors: Array<{ glyphId: string; error: string }>;
};

const ASSET_SERVICE = "http://127.0.0.1:8766";

export const EMPTY_PNG_SVG_MANIFEST: PngSvgLibraryManifest = {
  schemaVersion: 2,
  generatorVersion: "png2048-continuous-gradient-svg-v1",
  updatedAt: null,
  glyphCount: 0,
  pngStandard: { width: 2048, height: 2048, mode: "RGBA", background: "transparent", master: true },
  svgStandard: { viewBox: [0, 0, 1000, 1000], source: "PNG ink_rgba master only", rendering: "vector outline + continuous gradient" },
  glyphs: {},
};

export function glyphAssetUrl(path: string): string {
  return path;
}

export async function fetchPngSvgLibraryManifest(): Promise<PngSvgLibraryManifest> {
  try {
    const response = await fetch(`${ASSET_SERVICE}/api/assets/manifest?t=${Date.now()}`, { cache: "no-store" });
    if (response.ok) {
      const manifest = await response.json() as PngSvgLibraryManifest;
      if (manifest && manifest.glyphs) return manifest;
    }
  } catch {
    // The static fallback keeps the page readable when only the web process is
    // running. New assets still require the local library service.
  }
  const response = await fetch(`/library/png-svg-library.json?t=${Date.now()}`, { cache: "no-store" });
  if (response.status === 404) return EMPTY_PNG_SVG_MANIFEST;
  if (!response.ok) throw new Error(`PNG/SVG 字库索引读取失败：HTTP ${response.status}`);
  const manifest = await response.json() as PngSvgLibraryManifest;
  return manifest && manifest.glyphs ? manifest : EMPTY_PNG_SVG_MANIFEST;
}

export async function ensureGlyphAssets(
  glyphs: Array<{ id: string; char: string }>,
  target: "png" | "all" = "png",
): Promise<GenerateAssetsResponse> {
  const glyphMap = new Map<string, { id: string; char: string }>();
  glyphs.forEach(glyph => {
    if (!glyphMap.has(glyph.id)) glyphMap.set(glyph.id, { id: glyph.id, char: glyph.char });
  });
  if (!glyphMap.size) throw new Error("当前没有可生成的字形。");
  if (glyphMap.size > 500) throw new Error("一次最多补齐 500 个字形，请先输入单字或缩小卷册、页码范围。");
  let response: Response;
  try {
    response = await fetch(`${ASSET_SERVICE}/api/assets/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ glyphs: [...glyphMap.values()], target }),
    });
  } catch {
    throw new Error("无法连接本地 PNG/SVG 字库服务。请重新双击“打开永乐大典集字系统.cmd”，然后刷新页面。");
  }
  const payload = await response.json().catch(() => ({})) as Partial<GenerateAssetsResponse> & { error?: string };
  if (!response.ok && response.status !== 207) throw new Error(payload.error || `PNG/SVG 生成失败：HTTP ${response.status}`);
  const result: GenerateAssetsResponse = {
    requested: payload.requested || glyphMap.size,
    ready: payload.ready || 0,
    generated: payload.generated || 0,
    reused: payload.reused || 0,
    entries: payload.entries || [],
    excluded: payload.excluded || [],
    errors: payload.errors || [],
  };
  if (result.excluded.length || result.errors.length) {
    const excluded = result.excluded.slice(0, 3).map(item => `${item.glyphId}：${item.reason}`);
    const errors = result.errors.slice(0, 3).map(item => `${item.glyphId}：${item.error}`);
    throw new Error(`部分字形未完成：${[...excluded, ...errors].join("；")}`);
  }
  return result;
}

export async function ensureArticlePngLibrary(sentences: SavedSentence[]): Promise<GenerateAssetsResponse> {
  const glyphs = sentences.flatMap(sentence => sentence.glyphs.map(glyph => ({ id: glyph.glyphId, char: glyph.char })));
  if (!glyphs.length) throw new Error("当前文章没有可生成 PNG 的字形。");
  return { requested: glyphs.length, ready: glyphs.length, generated: 0, reused: glyphs.length, entries: [], excluded: [], errors: [] };
}

export function articleWithPngMasters(
  sentences: SavedSentence[],
  manifest: PngSvgLibraryManifest,
): SavedSentence[] {
  return sentences.map(sentence => ({
    ...sentence,
    glyphs: sentence.glyphs.map(glyph => {
      const entry = manifest.glyphs[glyph.glyphId];
      if (!entry?.png?.inkRgba) throw new Error(`PNG 字库缺少“${glyph.char}”（${glyph.glyphId}）。`);
      return { ...glyph, image: glyphAssetUrl(entry.png.inkRgba) };
    }),
  }));
}
