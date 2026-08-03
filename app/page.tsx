"use client";

import { useEffect, useMemo, useState } from "react";
import { articleGeometry, exportArticleDocx, paginateArticle, type SavedSentence } from "./article-export";
import {
  EMPTY_PNG_SVG_MANIFEST,
  articleWithPngMasters,
  ensureArticlePngLibrary,
  ensureGlyphAssets,
  fetchPngSvgLibraryManifest,
  glyphAssetUrl,
  type PngSvgLibraryEntry,
  type PngSvgLibraryManifest,
} from "./png-gradient-library";

type Glyph = {id:string;char:string;page:number;bbox:number[];image:string;confidence:number;segmentationConfidence:number;segmentationMethod:string;redMarks:string[];deleted:boolean;documentId?:string;documentLabel?:string};
type LibraryPage = {page:number;documentId?:string;documentLabel?:string;pageKey?:string};
type LibraryDocument = {id:string;title?:string;label?:string;pageCount?:number};
type LibraryData = {document:{title:string;pdfPages:string|number;autoExclusionRule:string};documents:LibraryDocument[];pages:LibraryPage[];glyphs:Glyph[]};
type Mode = "search" | "compose" | "stats";
type WorkspacePage = "screening" | "final" | "article";
type LibraryKind = "raster" | "png";
type GroupedStat = {char:string;variants:Set<string>;totalCount:number;redMarkedCount:number;autoDeletedCount:number;searchableCount:number;ruleApplied:boolean};
const KEY = "yongle-glyph-review-v1";
const PAGE65_FIX_KEY = "yongle-glyph-page65-fix-v1";
const AUDIT_FIX_KEY = "yongle-glyph-audit-fix-20260720";
const AUDIT_FIX_IDS = new Set([
  "YLDD_D001_P000019_R01_G006","YLDD_D001_P000039_R01_G006","YLDD_D001_P000041_R01_G006","YLDD_D001_P000064_R01_G006",
  "YLDD_D002_P000031_R01_G006","YLDD_D002_P000033_R01_G006","YLDD_D002_P000057_R01_G006","YLDD_D003_P000077_R06_G012",
  "YLDD_D003_P000084_R01_G006","YLDD_D004_P000004_R01_G006","YLDD_D004_P000028_R02_G013","YLDD_D004_P000028_R02_G014",
  "YLDD_D004_P000029_R02_G018","YLDD_D004_P000029_R02_G019","YLDD_D004_P000050_R13_G013","YLDD_D004_P000050_R13_G014",
  "YLDD_D004_P000053_R06_G018","YLDD_D004_P000053_R13_G016","YLDD_D004_P000064_R02_G006",
]);
const EMPTY_LIBRARY:LibraryData={document:{title:"共享字库",pdfPages:"正在读取",autoExclusionRule:"正在读取共享字库规则"},documents:[],pages:[],glyphs:[]};
let variantMap:Record<string,string>={};

function canonicalChar(char:string){ return variantMap[char]||char; }
function variantLabel(char:string,variants:Set<string>){ return [char,...[...variants].filter(item=>item!==char).sort((a,b)=>a.localeCompare(b,"zh-Hans-CN"))].join("／"); }
function glyphImage(g:Glyph){ return `${g.image}?v=${g.bbox.join("-")}-${g.segmentationMethod}`; }
function glyphDocumentId(g:Glyph){ return g.documentId||"D001"; }
function glyphPageKey(g:Glyph){ return `${glyphDocumentId(g)}:${g.page}`; }
function pageInfo(p:LibraryPage,documentLabels:Record<string,string>){
  const extended=p as typeof p & {documentId?:string;documentLabel?:string;pageKey?:string};
  const documentId=extended.documentId||"D001";
  return {key:extended.pageKey||`${documentId}:${p.page}`,documentId,label:documentLabels[documentId]||extended.documentLabel||"顶字卷11953—11955"};
}
function locationDocumentId(value:string){ return value==="all"?null:value.startsWith("doc:")?value.slice(4):value.split(":")[0]; }
function matchesLocation(g:Glyph,value:string){ return value==="all"||(value.startsWith("doc:")?glyphDocumentId(g)===value.slice(4):glyphPageKey(g)===value); }
function libraryDocumentName(document:LibraryDocument,documentLabels:Record<string,string>){ return documentLabels[document.id]||document.label||document.title||document.id; }
function LibraryLocationSelect({value,onChange,ariaLabel,documents,pages,documentLabels,onDocumentLabelChange}:{value:string;onChange:(value:string)=>void;ariaLabel:string;documents:LibraryDocument[];pages:LibraryPage[];documentLabels:Record<string,string>;onDocumentLabelChange:(documentId:string,title:string)=>void}){
  const selectedDocumentId=locationDocumentId(value);
  const selectedDocument=documents.find(item=>item.id===selectedDocumentId);
  return <div className="location-filter">
    <select aria-label={ariaLabel} value={value} onChange={event=>onChange(event.target.value)}>
      <option value="all">全部卷册与页面</option>
      {documents.map(document=><optgroup key={document.id} label={libraryDocumentName(document,documentLabels)}>
        <option value={`doc:${document.id}`}>{libraryDocumentName(document,documentLabels)} · 全部 PDF 切片</option>
        {pages.filter(item=>pageInfo(item,documentLabels).documentId===document.id).map(item=>{const info=pageInfo(item,documentLabels);return <option key={info.key} value={info.key}>　PDF 第 {item.page} 页</option>})}
      </optgroup>)}
    </select>
    <label className="document-name-editor"><span>当前 PDF 书名</span><input aria-label={`${ariaLabel}的当前PDF书名`} value={selectedDocument?libraryDocumentName(selectedDocument,documentLabels):""} disabled={!selectedDocument} placeholder="请先选择一本 PDF" onChange={event=>{if(selectedDocument)onDocumentLabelChange(selectedDocument.id,event.target.value)}} /></label>
  </div>;
}

export default function Home() {
  const [data,setData]=useState<LibraryData>(EMPTY_LIBRARY);
  const [libraryStatus,setLibraryStatus]=useState<"loading"|"ready"|"error">("loading");
  const [libraryError,setLibraryError]=useState("");
  const [query, setQuery] = useState("佛");
  const [statsQuery, setStatsQuery] = useState("");
  const [mode, setMode] = useState<Mode>("search");
  const [finalMode, setFinalMode] = useState<Mode>("search");
  const [screeningLibraryKind, setScreeningLibraryKind] = useState<LibraryKind>("raster");
  const [finalLibraryKind, setFinalLibraryKind] = useState<LibraryKind>("raster");
  const [finalQuery, setFinalQuery] = useState("佛");
  const [workspacePage, setWorkspacePage] = useState<WorkspacePage>("screening");
  const [removed, setRemoved] = useState<string[]>([]);
  const [labels, setLabels] = useState<Record<string,string>>({});
  const [documentLabels, setDocumentLabels] = useState<Record<string,string>>({});
  const [compositionSelected, setCompositionSelected] = useState<Record<number,string>>({});
  const [finalCompositionSelected, setFinalCompositionSelected] = useState<Record<number,string>>({});
  const [finalized, setFinalized] = useState<string[]>([]);
  const [sentences, setSentences] = useState<SavedSentence[]>([]);
  const [articleSentenceIds, setArticleSentenceIds] = useState<string[]>([]);
  const [articleTitle, setArticleTitle] = useState("永乐大典集字文章");
  const [articleCellMm, setArticleCellMm] = useState(18);
  const [exporting, setExporting] = useState<"original-docx"|"png-docx"|null>(null);
  const [assetManifest, setAssetManifest] = useState<PngSvgLibraryManifest>(EMPTY_PNG_SVG_MANIFEST);
  const [assetGenerating, setAssetGenerating] = useState(false);
  const [assetMessage, setAssetMessage] = useState("");
  const [articleMessage, setArticleMessage] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [page, setPage] = useState<string>("all");
  const [finalPage, setFinalPage] = useState<string>("all");
  useEffect(()=>{let cancelled=false;Promise.all([fetch("/library/glyph-data.json",{cache:"no-store"}),fetch("/library/char-variants.json",{cache:"no-store"})]).then(async responses=>{for(const response of responses)if(!response.ok)throw new Error(`共享字库读取失败：HTTP ${response.status}`);return Promise.all(responses.map(response=>response.json()));}).then(([nextData,nextVariants])=>{if(cancelled)return;variantMap=nextVariants as Record<string,string>;setData(nextData as LibraryData);setLibraryStatus("ready");}).catch(error=>{if(cancelled)return;setLibraryError(error instanceof Error?error.message:"共享字库读取失败");setLibraryStatus("error");});return()=>{cancelled=true};},[]);
  useEffect(()=>{let cancelled=false;fetchPngSvgLibraryManifest().then(manifest=>{if(!cancelled)setAssetManifest(manifest)}).catch(()=>{if(!cancelled)setAssetManifest(EMPTY_PNG_SVG_MANIFEST)});return()=>{cancelled=true};},[]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only localStorage hydration
  useEffect(() => { if(libraryStatus!=="ready")return;const v=localStorage.getItem(KEY); if(v){const s=JSON.parse(v);const savedSentences:Array<SavedSentence>=Array.isArray(s.sentences)?s.sentences:[];let savedLabels=s.labels||{};if(!localStorage.getItem(PAGE65_FIX_KEY)){const correctedIds=new Set(data.glyphs.filter(g=>g.segmentationMethod==="projection_valley_safe_padding_v3_page65_signature_override").map(g=>g.id));savedLabels=Object.fromEntries(Object.entries(savedLabels).filter(([id])=>!correctedIds.has(id)));localStorage.setItem(PAGE65_FIX_KEY,"1");}if(!localStorage.getItem(AUDIT_FIX_KEY)){savedLabels=Object.fromEntries(Object.entries(savedLabels).filter(([id])=>!AUDIT_FIX_IDS.has(id)));localStorage.setItem(AUDIT_FIX_KEY,"1");}localStorage.setItem(KEY,JSON.stringify({...s,labels:savedLabels}));setRemoved(s.removed||[]);setLabels(savedLabels);setDocumentLabels(s.documentLabels||{});setFinalized(s.finalized||[]);setSentences(savedSentences);setArticleSentenceIds(Array.isArray(s.articleSentenceIds)?s.articleSentenceIds:savedSentences.map(item=>item.id));setArticleTitle(s.articleTitle||"永乐大典集字文章");setArticleCellMm(s.articleCellMm||18);}else{localStorage.setItem(PAGE65_FIX_KEY,"1");localStorage.setItem(AUDIT_FIX_KEY,"1");} setHydrated(true); },[libraryStatus,data]);
  useEffect(() => { if(hydrated)localStorage.setItem(KEY,JSON.stringify({removed,labels,documentLabels,finalized,sentences,articleSentenceIds,articleTitle,articleCellMm})); },[hydrated,removed,labels,documentLabels,finalized,sentences,articleSentenceIds,articleTitle,articleCellMm]);

  const automaticallyExcluded = data.glyphs.filter(g=>g.deleted).length;
  const searchableMaster = useMemo(() => data.glyphs.filter(g=>!g.deleted),[data]);
  const glyphs = useMemo(() => searchableMaster.map(g=>({...g,char:labels[g.id]||g.char})).filter(g=>!removed.includes(g.id)),[searchableMaster,removed,labels]);
  const chars=[...query].filter(c=>!/[\s，。！？、；：,.!?]/.test(c));
  const canonicalQueryChars=new Set(chars.map(canonicalChar));
  const results = glyphs.filter(g => matchesLocation(g,page) && (!query.trim()||canonicalQueryChars.has(canonicalChar(g.char))));
  const finalizedGlyphs = finalized.map(id=>glyphs.find(g=>g.id===id)).filter((g):g is NonNullable<typeof g>=>Boolean(g));
  const assetGlyphs = glyphs.filter(g=>Boolean(assetManifest.glyphs[g.id]));
  const screeningAssetResults = results.filter(g=>Boolean(assetManifest.glyphs[g.id]));
  const finalChars=[...finalQuery].filter(c=>!/[\s，。！？、；：,.!?]/.test(c));
  const canonicalFinalChars=new Set(finalChars.map(canonicalChar));
  const finalResults=finalizedGlyphs.filter(g=>matchesLocation(g,finalPage)&&(!finalQuery.trim()||canonicalFinalChars.has(canonicalChar(g.char))));
  const finalAssetResults=finalizedGlyphs.filter(g=>Boolean(assetManifest.glyphs[g.id])&&matchesLocation(g,finalPage)&&(!finalQuery.trim()||canonicalFinalChars.has(canonicalChar(g.char))));
  const finalCountMap=new Map<string,{char:string;variants:Set<string>;totalCount:number;redMarkedCount:number;pages:Set<string>}>();
  finalizedGlyphs.forEach(g=>{const key=canonicalChar(g.char);const row=finalCountMap.get(key)||{char:key,variants:new Set<string>(),totalCount:0,redMarkedCount:0,pages:new Set<string>()};row.variants.add(g.char);row.totalCount+=1;row.redMarkedCount+=g.redMarks.length>0?1:0;row.pages.add(glyphPageKey(g));finalCountMap.set(key,row)});
  const finalStats=[...finalCountMap.values()].filter(row=>row.totalCount>1).sort((a,b)=>b.totalCount-a.totalCount||a.char.localeCompare(b.char));
  const groupedDuplicateStats=useMemo(()=>{const map=new Map<string,GroupedStat>();data.glyphs.forEach(g=>{const key=canonicalChar(g.char);const row=map.get(key)||{char:key,variants:new Set<string>(),totalCount:0,redMarkedCount:0,autoDeletedCount:0,searchableCount:0,ruleApplied:false};row.variants.add(g.char);row.totalCount+=1;row.redMarkedCount+=g.redMarks.length>0?1:0;row.autoDeletedCount+=g.deleted?1:0;row.searchableCount+=g.deleted?0:1;row.ruleApplied=row.ruleApplied||g.deleted;map.set(key,row)});return [...map.values()].filter(row=>row.totalCount>1).sort((a,b)=>b.totalCount-a.totalCount||a.char.localeCompare(b.char));},[data]);
  const statsNeedle=canonicalChar([...statsQuery.trim()][0]||"");
  const stats = groupedDuplicateStats.filter(row=>!statsQuery.trim()||row.char===statsNeedle);
  const localRemoved = removed.filter(id=>searchableMaster.some(g=>g.id===id)).length;
  const finalPicks=finalChars.map((char,index)=>{const options=finalizedGlyphs.filter(g=>canonicalChar(g.char)===canonicalChar(char)&&matchesLocation(g,finalPage));return options.find(g=>g.id===(finalCompositionSelected[index]||options[0]?.id));});
  const articleSentences=useMemo(()=>articleSentenceIds.map(id=>sentences.find(item=>item.id===id)).filter((item):item is SavedSentence=>Boolean(item)),[articleSentenceIds,sentences]);
  const articlePages=useMemo(()=>paginateArticle(articleSentences,articleCellMm),[articleSentences,articleCellMm]);
  const articleLayout=articleGeometry(articleCellMm);
  function documentName(document:LibraryDocument){ return libraryDocumentName(document,documentLabels); }
  function displayGlyphDocumentLabel(g:Glyph){
    const document=data.documents.find(item=>item.id===glyphDocumentId(g));
    return documentLabels[glyphDocumentId(g)]||g.documentLabel||(document?documentName(document):"顶字卷11953—11955");
  }
  function remove(id:string){ setRemoved(v=>v.includes(id)?v:[...v,id]); setFinalized(v=>v.filter(item=>item!==id)); }
  function toggleFinalized(id:string){ setFinalized(v=>v.includes(id)?v.filter(item=>item!==id):[...v,id]); }
  function removeFromFinal(id:string){ setFinalized(v=>v.filter(item=>item!==id)); setFinalCompositionSelected(v=>Object.fromEntries(Object.entries(v).filter(([,value])=>value!==id))); }
  function reset(){ if(confirm("恢复本机删除、改字和定稿选择？")){setRemoved([]);setLabels({});setFinalized([]);} }
  function saveFinalSentence(){
    if(!finalChars.length){setArticleMessage("请先输入一句话。 ");return;}
    if(finalPicks.some(g=>!g)){
      const missingIndexes=finalPicks.map((glyph,index)=>glyph?null:index).filter((index):index is number=>index!==null);
      const hiddenByPage=missingIndexes.every(index=>finalizedGlyphs.some(g=>canonicalChar(g.char)===canonicalChar(finalChars[index])));
      if(finalPage!=="all"&&hiddenByPage){setFinalPage("all");setFinalCompositionSelected({});setArticleMessage("第二句话的部分候选被页码筛选隐藏，已自动切换到“全部卷册与页面”，请确认字形后再次保存。 ");return;}
      const missingChars=[...new Set(missingIndexes.map(index=>finalChars[index]))];
      setArticleMessage(`还不能保存：定稿库中缺少“${missingChars.join("、")}”的可用切片。请先到筛选页面把这些字选入定稿库。`);return;
    }
    const sentenceContent={text:finalQuery.trim(),glyphs:finalPicks.map((g,index)=>({char:finalChars[index],glyphId:g!.id,image:glyphImage(g!)}))};
    const newSentence={...sentenceContent,id:`sentence-${crypto.randomUUID()}`};
    setSentences(items=>[...items,newSentence]);setFinalQuery("");setFinalCompositionSelected({});setFinalPage("all");setArticleMessage(`已保存“${sentenceContent.text}”到句子库。可以继续输入并保存下一句话。`);
  }
  function toggleArticleSentence(id:string){setArticleSentenceIds(ids=>ids.includes(id)?ids.filter(item=>item!==id):[...ids,id]);}
  function moveArticleSentence(index:number,direction:-1|1){setArticleSentenceIds(ids=>{const target=index+direction;if(target<0||target>=ids.length)return ids;const next=[...ids];[next[index],next[target]]=[next[target],next[index]];return next;});}
  function deleteSentence(id:string){setSentences(items=>items.filter(item=>item.id!==id));setArticleSentenceIds(ids=>ids.filter(item=>item!==id));}
  async function generateCurrentSearchAssets(){
    if(!results.length){setAssetMessage("当前检索没有可生成的字形。");return;}
    try{
      setAssetGenerating(true);setAssetMessage("正在从原始切片生成 PNG 母版……");
      const generated=await ensureGlyphAssets(results.map(g=>({id:g.id,char:g.char})));
      const manifest=await fetchPngSvgLibraryManifest();setAssetManifest(manifest);
      setAssetMessage(`当前 PNG 检索已补齐：新增 ${generated.generated} 个，复用 ${generated.reused} 个。`);
    }catch(error){setAssetMessage(error instanceof Error?error.message:"PNG 生成失败，请重试。");}
    finally{setAssetGenerating(false);}
  }
  async function runExport(format:"original-docx"|"png-docx"){
    if(!articleSentences.length){setArticleMessage("请先从句子库选入至少一句话。 ");return;}
    try{
      setExporting(format);
      const settings={title:articleTitle,cellMm:articleCellMm};
      if(format==="original-docx"){
        setArticleMessage("正在使用原始彩色切片生成原版 Word……");
        await exportArticleDocx(articleSentences,{...settings,title:`${articleTitle}-原版`});
        setArticleMessage("原版 Word 已生成；每个汉字仍是可单独调整的图片。");
      }else{
        setArticleMessage("正在检查并补齐本文所需的 PNG 母版……");
        const assetResult=await ensureArticlePngLibrary(articleSentences);
        const nextManifest=await fetchPngSvgLibraryManifest();setAssetManifest(nextManifest);
        await exportArticleDocx(articleWithPngMasters(articleSentences,nextManifest),{...settings,title:`${articleTitle}-PNG`});
        setArticleMessage(`PNG Word 已生成；PNG 字库新增 ${assetResult.generated} 个、复用 ${assetResult.reused} 个。`);
      }
    }catch(error){setArticleMessage(error instanceof Error?error.message:"导出失败，请重试。 ");}finally{setExporting(null);}
  }

  function GlyphCard({g,index,finalView=false}:{g:Glyph & {char:string},index?:number,finalView?:boolean}){
    const chosen=index!==undefined && (finalView?finalCompositionSelected[index]:compositionSelected[index])===g.id;
    const inFinal=finalized.includes(g.id);
    return <article className={`glyph-card ${chosen?"chosen":""} ${inFinal&&!finalView?"in-final":""}`} onClick={()=>{if(window.getSelection()?.toString())return;if(index===undefined)return;if(finalView)setFinalCompositionSelected(s=>({...s,[index]:g.id}));else setCompositionSelected(s=>({...s,[index]:g.id}))}}>
      <img src={glyphImage(g)} alt={`${g.char}，${displayGlyphDocumentLabel(g)}第${g.page}页切片`} />
      <div className="glyph-meta"><b>{g.char}</b><span>{displayGlyphDocumentLabel(g)} · 第 {g.page} 页 · 切片 {Math.round(g.segmentationConfidence*100)}% · OCR {Math.round(g.confidence*100)}%</span></div>
      {g.redMarks.length>0&&<div className="retained-mark">红色标记保留：该字切片少于 5 个</div>}
      <div className="glyph-actions">
        {finalView?<button className="danger" onClick={e=>{e.stopPropagation();removeFromFinal(g.id)}}>删除切片</button>:<>
          <button onClick={e=>{e.stopPropagation();const c=prompt("修正对应汉字",g.char);if(c?.trim())setLabels(v=>({...v,[g.id]:[...c.trim()][0]}));}}>改字</button>
          <button className={inFinal?"selected-action":""} onClick={e=>{e.stopPropagation();toggleFinalized(g.id)}}>{inFinal?"已选":"选字"}</button>
          <button className="danger" onClick={e=>{e.stopPropagation();remove(g.id)}}>删除切片</button>
        </>}
      </div>
      <details><summary>来源坐标</summary><code>{g.id}<br/>x {g.bbox[0]}, y {g.bbox[1]}, w {g.bbox[2]}, h {g.bbox[3]}</code></details>
    </article>
  }

  function AssetGlyphCard({g,entry}:{g:Glyph & {char:string},entry:PngSvgLibraryEntry}){
    const image=entry.png.inkRgba;
    return <article className="glyph-card svg-glyph-card">
      <img src={`${glyphAssetUrl(image)}?v=${encodeURIComponent(entry.generatedAt)}`} alt={`${g.char}的PNG墨迹母版`} />
      <div className="glyph-meta"><b>{g.char}</b><span>{displayGlyphDocumentLabel(g)} · 第 {g.page} 页 · 2048×2048 RGBA PNG</span></div>
      <div className="svg-status">{entry.qualityStatus==="generated_pending_visual_review"?"已生成 · 待人工复核":"已生成 PNG 字库"}</div>
      <details><summary>PNG 母版文件</summary><code>{g.id}<br/>{entry.png.source}<br/>{entry.png.inkRgba}</code></details>
    </article>
  }

  if(libraryStatus!=="ready")return <main><section className="empty"><b>{libraryStatus==="error"?"共享字库无法读取":"正在读取 GlyphLibrary 共享字库……"}</b><p>{libraryStatus==="error"?libraryError:"首次加载约需数秒，后续新增字库不需要重新复制到 V02。"}</p></section></main>;

  return <main>
    <header className="masthead"><div><p className="eyebrow">《永乐大典》· 顶字卷字库</p><h1>古籍集字系统</h1><p>顶字卷（卷11953—11955）· {data.document.pdfPages} · 定稿选字与竖排文章</p></div><div className="seal">顶<br/>字</div></header>
    <div className="page-switch" aria-label="集字工作页面"><button className={workspacePage==="screening"?"active":""} onClick={()=>setWorkspacePage("screening")}><b>筛选页面</b><span>改字、选字与 PNG 查询</span></button><button className={workspacePage==="final"?"active":""} onClick={()=>setWorkspacePage("final")}><b>定稿页面</b><span>位图 {finalizedGlyphs.length} 个 · PNG {assetManifest.glyphCount} 个</span></button><button className={workspacePage==="article"?"active":""} onClick={()=>setWorkspacePage("article")}><b>集字文章页面</b><span>句子库 {sentences.length} 句 · 当前文章 {articleSentences.length} 句</span></button></div>
    {workspacePage==="screening"?<><section className="workbench">
      <nav><button className={mode==="search"?"active":""} onClick={()=>setMode("search")}>单字检索</button><button className={mode==="compose"?"active":""} onClick={()=>setMode("compose")}>一句集字</button><button className={mode==="stats"?"active":""} onClick={()=>setMode("stats")}>重复字统计</button></nav>
      {mode!=="stats"?<>
        <label className="input-label">{mode==="search"?"输入一个汉字":"输入一句话"}<textarea value={query} maxLength={mode==="search"?1:80} onChange={e=>{setQuery(e.target.value);setCompositionSelected({})}} placeholder={mode==="search"?"如：佛":"如：南无阿弥陀佛"}/></label>
        <div className="filters"><LibraryLocationSelect ariaLabel="筛选页面卷册与页码" value={page} onChange={value=>{setPage(value);setCompositionSelected({})}} documents={data.documents} pages={data.pages} documentLabels={documentLabels} onDocumentLabelChange={(documentId,title)=>setDocumentLabels(items=>({...items,[documentId]:title}))}/>{mode==="search"&&<label className="library-kind-select"><span>查看字库</span><select aria-label="筛选页面字库类型" value={screeningLibraryKind} onChange={e=>{setScreeningLibraryKind(e.target.value as LibraryKind);setAssetMessage("")}}><option value="raster">原始切片</option><option value="png">PNG 墨迹母版</option></select></label>}<span>{screeningLibraryKind==="raster"||mode!=="search"?`${glyphs.length} 个可搜索切片 · 已选 ${finalizedGlyphs.length} · 自动排除 ${automaticallyExcluded} · 本机删除 ${localRemoved}`:`${assetGlyphs.length} 个 PNG 字形 · 当前匹配 ${screeningAssetResults.length} 个`}</span>{mode==="search"&&screeningLibraryKind!=="raster"&&<button onClick={generateCurrentSearchAssets} disabled={assetGenerating}>{assetGenerating?"正在补齐……":"补齐当前PNG字库"}</button>}<button onClick={reset}>恢复本机记录</button></div>
        {assetMessage&&mode==="search"&&<p className="article-message">{assetMessage}</p>}
      </>:<div className="rule-note"><b>自动筛选规则</b><span>{data.document.autoExclusionRule}</span></div>}
    </section>

    {mode==="search" ? <section><div className="section-title"><h2>{screeningLibraryKind==="raster"?`“${query||"全部"}”的原始切片`:`“${query||"全部"}”的 PNG 母版`}</h2><span>{screeningLibraryKind==="raster"?results.length:screeningAssetResults.length} 个候选</span></div><div className="glyph-grid">{screeningLibraryKind==="raster"?results.map(g=><GlyphCard key={g.id} g={g}/>):screeningAssetResults.map(g=><AssetGlyphCard key={g.id} g={g} entry={assetManifest.glyphs[g.id]}/>)}</div>{screeningLibraryKind==="raster"?!results.length&&<Empty/>:!screeningAssetResults.length&&<div className="empty"><b>当前 PNG 字库中没有匹配字形</b><p>点击“补齐当前PNG字库”，系统只会建立 PNG 母版。</p></div>}</section>
    : mode==="compose" ? <section className="composition">
      <div className="section-title"><h2>逐字选形</h2><span>点击候选即可替换</span></div>
      {chars.map((char,i)=>{const options=glyphs.filter(g=>canonicalChar(g.char)===canonicalChar(char)&&matchesLocation(g,page));const pick=options.find(g=>g.id===(compositionSelected[i]||options[0]?.id));return <div className="char-row" key={`${char}-${i}`}><div className="position"><span>{i+1}</span><b>{char}</b>{pick?<img src={glyphImage(pick)} alt={char}/>:<em>缺字</em>}</div><div className="row-options">{options.slice(0,12).map(g=><GlyphCard key={g.id} g={g} index={i}/>)}</div></div>})}
      {!chars.length&&<Empty/>}
    </section>
    : <section className="stats-section">
      <div className="section-title"><h2>重复字数统计表</h2><span>{groupedDuplicateStats.length} 个简繁合并重复字组</span></div>
      <div className="stats-summary"><div><b>{data.glyphs.length}</b><span>切片总数</span></div><div><b>{groupedDuplicateStats.length}</b><span>简繁合并重复字组</span></div><div><b>{automaticallyExcluded}</b><span>红标自动排除</span></div><div><b>{searchableMaster.length}</b><span>可搜索切片</span></div></div>
      <label className="stats-filter">筛选汉字<input value={statsQuery} maxLength={1} onChange={e=>setStatsQuery(e.target.value)} placeholder="如：佛"/></label>
      <div className="stats-table-wrap"><table><thead><tr><th>汉字（简／繁）</th><th>切片总数</th><th>带红标</th><th>自动排除</th><th>可搜索</th><th>规则</th></tr></thead><tbody>{stats.map(row=><tr key={row.char}><td className="stat-char">{variantLabel(row.char,row.variants)}</td><td>{row.totalCount}</td><td>{row.redMarkedCount}</td><td className={row.autoDeletedCount?"excluded-count":""}>{row.autoDeletedCount}</td><td>{row.searchableCount}</td><td>{row.ruleApplied?"已执行红标筛选":"全部保留"}</td></tr>)}</tbody></table></div>
    </section>}</>:workspacePage==="final"?<><section className="workbench final-workbench">
      <nav><button className={finalMode==="search"?"active":""} onClick={()=>setFinalMode("search")}>单字检索</button><button className={finalMode==="compose"?"active":""} onClick={()=>setFinalMode("compose")}>一句集字</button><button className={finalMode==="stats"?"active":""} onClick={()=>setFinalMode("stats")}>重复字统计</button></nav>
      {finalMode!=="stats"?<>
        <label className="input-label">{finalMode==="search"?"检索定稿汉字":"输入定稿句子"}<textarea value={finalQuery} maxLength={finalMode==="search"?1:80} onChange={e=>{setFinalQuery(e.target.value);setFinalCompositionSelected({});setArticleMessage("")}} placeholder={finalMode==="search"?"如：佛":"如：南无阿弥陀佛"}/></label>
        <div className="filters"><LibraryLocationSelect ariaLabel="定稿页面卷册与页码" value={finalPage} onChange={value=>{setFinalPage(value);setFinalCompositionSelected({})}} documents={data.documents} pages={data.pages} documentLabels={documentLabels} onDocumentLabelChange={(documentId,title)=>setDocumentLabels(items=>({...items,[documentId]:title}))}/>{finalMode==="search"&&<label className="library-kind-select"><span>查看字库</span><select aria-label="定稿页面字库类型" value={finalLibraryKind} onChange={e=>setFinalLibraryKind(e.target.value as LibraryKind)}><option value="raster">位图定稿库</option><option value="png">PNG 墨迹母版</option></select></label>}<span>{finalLibraryKind!=="raster"&&finalMode==="search"?`${finalAssetResults.length} 个定稿 PNG 字形`:`${finalizedGlyphs.length} 个定稿切片 · ${finalCountMap.size} 个汉字`}</span></div>
      </>:<div className="final-note"><b>定稿重复统计</b><span>只统计已经进入正式集字库的切片。</span></div>}
    </section>
    {finalMode==="search"?<section className="final-library"><div className="section-title"><h2>{finalLibraryKind==="raster"?"定稿字形检索":"定稿 PNG 母版检索"}</h2><span>{finalLibraryKind==="raster"?finalResults.length:finalAssetResults.length} 个候选</span></div><div className="final-note"><b>{finalLibraryKind==="raster"?"定稿页面":"PNG 母版"}</b><span>{finalLibraryKind==="raster"?"删除只会将切片移出定稿库，不会删除筛选页母版。":"这里显示去除背景与红色批注后的 2048×2048 RGBA 长期母版。"}</span></div><div className="glyph-grid final-grid">{finalLibraryKind==="raster"?finalResults.map(g=><GlyphCard key={g.id} g={g} finalView/>):finalAssetResults.map(g=><AssetGlyphCard key={g.id} g={g} entry={assetManifest.glyphs[g.id]}/>)}</div>{finalLibraryKind==="raster"?!finalResults.length&&<FinalEmpty hasGlyphs={finalizedGlyphs.length>0}/>:!finalAssetResults.length&&<div className="empty"><b>PNG 字库中没有匹配字形</b><p>在筛选页面补齐当前PNG字库，或在集字文章页面导出PNG Word时自动生成。</p></div>}</section>
    :finalMode==="compose"?<section className="composition final-library"><div className="section-title"><h2>定稿逐字集字</h2><span>点击定稿候选即可替换</span></div><div className="sentence-save-bar"><div><b>保存为一句话 · 已保存 {sentences.length} 句</b><span>保存后输入框会自动清空，可立即继续制作下一句话。</span></div><button onClick={saveFinalSentence} disabled={!finalChars.length}>保存当前句子并继续</button></div>{articleMessage&&<p className="article-message">{articleMessage}</p>}{finalChars.map((char,i)=>{const options=finalizedGlyphs.filter(g=>canonicalChar(g.char)===canonicalChar(char)&&matchesLocation(g,finalPage));const pick=options.find(g=>g.id===(finalCompositionSelected[i]||options[0]?.id));return <div className="char-row" key={`${char}-${i}`}><div className="position"><span>{i+1}</span><b>{char}</b>{pick?<img src={glyphImage(pick)} alt={char}/>:<em>定稿库缺少“{char}”</em>}</div><div className="row-options">{options.map(g=><GlyphCard key={g.id} g={g} index={i} finalView/>)}</div></div>})}{!finalChars.length&&<FinalEmpty hasGlyphs={finalizedGlyphs.length>0}/>}</section>
    :<section className="stats-section final-library"><div className="section-title"><h2>定稿重复字统计</h2><span>{finalStats.length} 个简繁合并重复字组</span></div><div className="stats-summary"><div><b>{finalizedGlyphs.length}</b><span>定稿切片</span></div><div><b>{finalCountMap.size}</b><span>定稿汉字组</span></div><div><b>{finalStats.length}</b><span>简繁合并重复字组</span></div><div><b>{finalizedGlyphs.filter(g=>g.redMarks.length>0).length}</b><span>红标保留切片</span></div></div><div className="stats-table-wrap"><table><thead><tr><th>汉字（简／繁）</th><th>定稿切片数</th><th>涉及页面数</th><th>红标保留</th></tr></thead><tbody>{finalStats.map(row=><tr key={row.char}><td className="stat-char">{variantLabel(row.char,row.variants)}</td><td>{row.totalCount}</td><td>{row.pages.size}</td><td>{row.redMarkedCount}</td></tr>)}</tbody></table></div>{!finalStats.length&&<div className="empty"><b>暂无重复定稿字</b><p>同一简繁字组选择两个以上切片后，会在这里统计。</p></div>}</section>}</>:<>
      <section className="workbench article-workbench">
        <div className="article-controls"><label>文章名称<input value={articleTitle} maxLength={60} onChange={e=>setArticleTitle(e.target.value)}/></label><label>字形大小<select value={articleCellMm} onChange={e=>setArticleCellMm(Number(e.target.value))}><option value={15}>小字 · 每列约17字</option><option value={18}>中字 · 每列约14字</option><option value={21}>大字 · 每列约12字</option></select></label><div className="export-actions"><button onClick={()=>runExport("original-docx")} disabled={!articleSentences.length||Boolean(exporting)}>{exporting==="original-docx"?"正在生成……":"导出原版 Word"}</button><button className="primary" onClick={()=>runExport("png-docx")} disabled={!articleSentences.length||Boolean(exporting)}>{exporting==="png-docx"?"正在生成……":"导出 PNG Word"}</button></div></div>
        <div className="article-rule"><b>组文方式</b><span>原版 Word 直接使用现有彩色切片；PNG Word 会检查并补齐透明 PNG 母版。两种 Word 中每个汉字都是可单独调整的图片，SVG 与 PDF 暂停使用。</span><em>A4 · 每页 {articleLayout.columns} 列 × 每列 {articleLayout.rows} 字</em></div>
        {articleMessage&&<p className="article-message">{articleMessage}</p>}
      </section>
      <section className="article-editor sentence-library">
        <div className="section-title"><h2>已保存句子库</h2><span>共 {sentences.length} 句 · 已选入 {articleSentences.length} 句</span></div>
        {sentences.length?<><div className="sentence-pool-actions"><button onClick={()=>setArticleSentenceIds(sentences.map(item=>item.id))}>全部选入文章</button><button onClick={()=>setArticleSentenceIds([])} disabled={!articleSentences.length}>清空文章选句</button></div><div className="sentence-list">{sentences.map((sentence,index)=>{const selected=articleSentenceIds.includes(sentence.id);return <article className={`sentence-item sentence-library-item ${selected?"selected":""}`} key={sentence.id}><div className="sentence-choice"><span>句子 {index+1}</span><button className={selected?"selected-action":""} onClick={()=>toggleArticleSentence(sentence.id)}>{selected?"已选入文章":"选入文章"}</button></div><div className="sentence-content"><h3>{sentence.text}</h3><div>{sentence.glyphs.map((glyph,glyphIndex)=><img key={`${glyph.glyphId}-${glyphIndex}`} src={glyph.image} alt={glyph.char}/>)}</div></div><button className="remove-sentence" onClick={()=>deleteSentence(sentence.id)}>删除句子</button></article>})}</div></>:<div className="empty"><b>还没有保存的句子</b><p>进入定稿页面的“一句集字”，可以连续保存多句话；每句话都会加入这里。</p></div>}
      </section>
      <section className="article-editor current-article">
        <div className="section-title"><h2>当前文章句子顺序</h2><span>{articleSentences.length} 句 · {articleSentences.reduce((sum,item)=>sum+item.glyphs.length,0)} 个集字字符</span></div>
        {articleSentences.length?<div className="sentence-list">{articleSentences.map((sentence,index)=><article className="sentence-item selected" key={sentence.id}><div className="sentence-order"><b>{index+1}</b><button onClick={()=>moveArticleSentence(index,-1)} disabled={index===0}>上移</button><button onClick={()=>moveArticleSentence(index,1)} disabled={index===articleSentences.length-1}>下移</button></div><div className="sentence-content"><h3>{sentence.text}</h3><div>{sentence.glyphs.map((glyph,glyphIndex)=><img key={`${glyph.glyphId}-${glyphIndex}`} src={glyph.image} alt={glyph.char}/>)}</div></div><button className="remove-sentence" onClick={()=>toggleArticleSentence(sentence.id)}>移出文章</button></article>)}</div>:<div className="empty"><b>当前文章还没有选句</b><p>在上方句子库点击“选入文章”，可以一次选择多句话组成文章。</p></div>}
      </section>
      {articlePages.length>0&&<section className="article-preview"><div className="section-title"><h2>A4竖排预览</h2><span>{articlePages.length} 页 · 从右向左</span></div><div className="preview-pages">{articlePages.map((articlePage,pageIndex)=><div className="preview-page-wrap" key={pageIndex}><div className="vertical-page">{articlePage.columns.map((column,columnIndex)=><div className="article-column" key={`${column.sentenceId}-${columnIndex}`}>{column.glyphs.map((glyph,glyphIndex)=><img style={{width:`${articleCellMm*2.15}px`,height:`${articleCellMm*2.15}px`}} key={`${glyph.glyphId}-${glyphIndex}`} src={glyph.image} alt={glyph.char}/>)}</div>)}</div><span>第 {pageIndex+1} 页</span></div>)}</div></section>}
    </>}
    <footer><p>数据来源：{data.document.title}，PDF {data.document.pdfPages} 页 · V02。</p><p>{workspacePage==="screening"?"筛选页可查询原始切片与PNG母版；改字、删除和选字记录仅保存在当前浏览器。":workspacePage==="final"?"定稿页支持位图与PNG母版检索。":"句子、文章顺序与排版设置保存在当前浏览器，可导出原版Word或PNG Word。"}</p></footer>
  </main>
}

function Empty(){return <div className="empty"><b>尚无匹配字形</b><p>可换一个字，或在“改字”中修正 OCR 对应关系。</p></div>}
function FinalEmpty({hasGlyphs}:{hasGlyphs:boolean}){return <div className="empty"><b>{hasGlyphs?"定稿库中没有匹配字形":"定稿库还是空的"}</b><p>{hasGlyphs?"可换一个字或调整页面范围。":"返回筛选页面，在需要的字形卡片上点击“选字”，可以连续选择多个切片。"}</p></div>}
