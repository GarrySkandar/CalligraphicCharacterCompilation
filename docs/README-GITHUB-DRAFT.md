# 永乐大典集字系统 V02

> 用于《永乐大典》影印资料的本地单字检索、选字定稿与竖排集字导出工具。

这是一份供替换根目录 `README.md` 使用的发布稿。在确认许可证、资料授权和独立运行方案前，请不要把它与当前数据目录一同公开。

## 功能

- 从共享单字索引中按汉字、卷册和页码检索切片；支持简繁归并。
- 对候选字形进行本地改字、删除和定稿，所有工作记录保存在浏览器本地。
- 将定稿字形组合为多句文章，自动按 A4 竖排、自右向左分页。
- 导出原始切片 Word，或按需生成透明 PNG 墨迹母版后导出 PNG Word。
- 保留文档、页码、切片编号、坐标和 OCR/切片质量信息，便于核验来源。

## 架构

V02 是 React/Next 16/Vinext Web 应用。它读取只读的字库 JSON 索引；大体量的 PDF、整页图、切片和矢量资产由独立的 GlyphLibrary 管理。本地 PNG/SVG 服务默认运行在 `127.0.0.1:8766`。

详见 [架构说明](ARCHITECTURE.md)。

## 环境要求

- Node.js 22.13 或更高版本
- npm
- 若要生成 PNG/SVG 字形：Python 3，以及 GlyphLibrary 所需的 OpenCV、NumPy 等依赖
- 可用的字库索引和图像资源；本仓库默认不附带馆藏原件或完整切片数据

## 本地开发（源码模式）

```powershell
npm ci
npm run dev
```

开发服务器需要能够访问以下静态资源：

- `/library/glyph-data.json`
- `/library/char-variants.json`
- 与索引中 `image` 字段对应的切片文件

如果需要 PNG 母版生成能力，还应启动兼容的本机字库服务：

```powershell
python path/to/svg_library_server.py --host 127.0.0.1 --port 8766
```

> 当前工作区的 `打开永乐大典集字系统.cmd` 依赖同级 `../GlyphLibrary`，属于维护者本地启动脚本，不是克隆后即可运行的通用安装方式。

## 验证

```powershell
npm run lint
npm run build
```

发布前应将 `npm test` 更新为真实应用的断言，并在不含本地目录联接的干净目录中完成一次完整构建。

## 数据与权利

源码许可证不自动覆盖原始 PDF、页面图、单字切片或生成字形。发布数据前请为每个来源记录来源链接、权利状态、获取日期、再分发许可和署名要求。详见 [数据与权利说明](DATA_AND_RIGHTS.md)。

## 参与贡献

请阅读 [贡献指南](../CONTRIBUTING.md) 和 [安全策略](../SECURITY.md)。
