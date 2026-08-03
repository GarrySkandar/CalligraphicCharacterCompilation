# V02 架构说明

## 1. 项目定位

V02 是一个面向《永乐大典》影印资料的本地集字工作台。它把已经完成 OCR、切片和人工复核的单字索引展示为可检索的界面，支持选字定稿、按句集字、竖排分页，以及 Word 导出。

本仓库的边界是 **V02 Web 应用源码**。原始 PDF、整页图像、单字切片、生成的 PNG/SVG 字形与 OCR 产物属于独立的共享字库；这些大体量资料不应默认随源码仓库发布。

## 2. 运行时架构

```mermaid
flowchart LR
  User[浏览器] --> Web[V02 Web 应用\nReact + Next 16 + Vinext]
  Web --> Index[只读字库索引\n/library/glyph-data.json\n/library/char-variants.json]
  Web --> Store[浏览器 localStorage\n选字、改字、句子与版式]
  Web --> Asset[本机字库服务 :8766]
  Asset --> Library[共享 GlyphLibrary\n切片、PNG、SVG、元数据]
  Pipeline[Python 处理流水线\nOCR / 切片 / 汇总] --> Library
  Web --> Export[DOCX 导出\n原始切片或 PNG 母版]
```

### 2.1 Web 应用

- `app/page.tsx`：客户端主界面。提供筛选、定稿和集字文章三个工作区；加载只读索引，并把用户操作保存到浏览器 `localStorage`。
- `app/article-export.ts`：A4 竖排分页算法和 DOCX 导出。每列自右向左排列，字格可在 12–24 mm 间调整。
- `app/png-gradient-library.ts`：读取 PNG/SVG 资产索引，并通过本机服务按需生成 PNG 墨迹母版。
- `app/svg-library.ts`：旧版 SVG 资产索引与按需生成接口；当前主界面以 PNG 母版流程为主。
- `app/globals.css`、`app/selectable-text.css`：界面样式和可选中文本样式。

### 2.2 共享字库与本机服务

当前开发环境中，`public/library`、`public/pages`、`public/glyphs_v3`、`public/overlays`、`public/vectors` 等目录是 Windows 目录联接，实际指向同级的 `../GlyphLibrary`。V02 不复制这些资源。

`打开永乐大典集字系统.cmd` 会：

1. 检查并启动 `GlyphLibrary/tools/svg_library_server.py`（默认 `127.0.0.1:8766`）；
2. 启动 V02 已构建的 Web 服务（默认 `127.0.0.1:3000`）；
3. 在打开界面前确认 `/library/glyph-data.json` 可访问。

本机字库服务会从原始彩色切片生成透明 PNG 墨迹母版，并维护资产清单。其处理依赖 Python、OpenCV 和 NumPy；完整的 PDF 导入/OCR 流水线还依赖 PyMuPDF、Pillow 与 PaddleOCR。

### 2.3 数据流

1. Python 流水线从授权的 PDF 或图像资料生成整页图、切片记录和单字图像。
2. 汇总步骤生成 `glyph-data.json`、`documents.json`、`char-variants.json` 等只读索引。
3. V02 在浏览器中读取索引，按字、卷册、页面和简繁映射检索候选字形。
4. 用户的改字、删除、定稿、句子和文章设置仅写入当前浏览器，不写回共享字库。
5. 导出时，原版 Word 使用源切片；PNG Word 在需要时经 `:8766` 生成/复用 PNG 墨迹母版，再写入 DOCX。

## 3. 目录职责

| 目录/文件 | 职责 | 是否建议公开 |
| --- | --- | --- |
| `app/` | 前端、检索状态、文章排版与导出 | 是 |
| `build/`、`worker/`、`vite.config.ts` | Vinext/Cloudflare 构建与运行配置 | 是，先移除环境专属配置 |
| `scripts/` | V02 历史兼容与字库处理辅助脚本 | 可公开，需说明依赖和输入 |
| `public/` 中的普通 SVG | 站点静态图标 | 是 |
| `public/` 中的目录联接 | 对共享字库的本地入口 | 否；应由示例配置替代 |
| `data/` 中的目录联接 | 共享 OCR/切片数据入口 | 否；应由示例数据替代 |
| `dist/`、`node_modules/`、`.wrangler/`、日志 | 可再生构建/本机运行产物 | 否 |
| `.openai/hosting.json` | 当前工作区的托管项目绑定 | 否；发布前删除或替换为模板 |

## 4. 关键设计约束

- **本地优先**：字形生成服务只绑定 `127.0.0.1`，不应直接暴露到公网。
- **数据与应用解耦**：Web 应用依赖稳定的 JSON 索引与静态资源 URL，不应把原始馆藏资料直接打进发布包。
- **本地编辑不污染源数据**：审阅操作存放于 `localStorage`；需要共享的修订应通过字库流水线和审计流程进入正式元数据。
- **简繁归并**：检索由 `char-variants.json` 处理简繁映射，UI 仍保留字形原始字符和来源坐标。
- **可追溯性**：字形记录携带文档、页码、切片 ID、坐标、OCR 置信度、切片方式与红标信息。

## 5. 当前边界与已知事项

- V02 当前不是独立可复现仓库：它需要同级 `GlyphLibrary` 目录、目录联接和已生成的索引。
- 根目录 `README.md` 与测试文件仍为 Vinext 脚手架内容，不能代表实际项目行为。
- `package.json` 的 `private: true` 只禁止发布到 npm，不影响在 GitHub 公开源码。
- Cloudflare/Sites 配置保留了环境专属 `project_id`，不应原样公开。
- 原始资料、切片和衍生字形是否可再分发，需由资料权利人/来源许可确认后再决定是否发布数据集。
