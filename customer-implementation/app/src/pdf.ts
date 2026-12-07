import * as pdfjs from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {Source,Passage} from './domain.ts';
import {sha256} from './engine.ts';
import {tick,elapsed} from './timing.ts';

pdfjs.GlobalWorkerOptions.workerSrc = worker;

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_PAGES = 50;
const MAX_TEXT_UNITS = 250_000;
const MAX_ITEMS_PER_PAGE = 8_000;
const MAX_OPERATORS_PER_PAGE = 100_000;
const MAX_PAGE_EDGE = 6000;
const MAX_CANVAS_EDGE = 2048;
const MAX_CANVAS_PIXELS = 3_200_000;
const MAX_PDF_MS = 20_000;
const ENCRYPTED = 'Password-protected or encrypted PDFs are not supported. Obtain an authorized unlocked copy.';

type LoadTask = ReturnType<typeof pdfjs.getDocument>;
type Document = Awaited<LoadTask['promise']>;
type Page = Awaited<ReturnType<Document['getPage']>>;
type TextRun = {text:string; x:number; y:number; right:number; bottom:number; baseline:number; height:number};

function checkedBytes(bytes: Uint8Array) {
  if (!bytes.length) throw Error('The PDF is empty.');
  if (bytes.length > MAX_BYTES) throw Error('PDF exceeds the 20 MB demonstration limit.');
  const ascii = new TextDecoder('ascii');
  if (!/%PDF-\d\.\d/.test(ascii.decode(bytes.subarray(0,1024)))) {
    throw Error('This is not a supported PDF file.');
  }
  if (!/%%EOF[\x00\x09\x0a\x0c\x0d\x20]*$/.test(ascii.decode(bytes.subarray(-1024)))) {
    throw Error('The PDF appears incomplete or damaged. Obtain a complete copy.');
  }
}

// One scoped same-origin decoding worker per browser tab; per-PDF tasks remain
// independent and are destroyed after use. Retain the native PDF.js handshake.
let decoder:pdfjs.PDFWorker|undefined;
function getDecoder(){
  if(decoder&&!decoder.destroyed)return decoder;
  const t=tick(),initial=new pdfjs.PDFWorker({});
  decoder=initial;
  initial.promise.then(()=>elapsed('decoder initialization',t)).catch(()=>{if(decoder===initial)decoder=undefined;});
  return initial;
}
export function warmPdfDecoder(){getDecoder();}
function discardDecoder(initial:pdfjs.PDFWorker){
  if(decoder===initial)decoder=undefined;
  initial.destroy();
}
function startDocument(bytes: Uint8Array) {
  const decoder=getDecoder();
  const t=tick();
  const task = pdfjs.getDocument({
    worker:decoder,
    data:bytes.slice(), stopAtErrors:true, enableXfa:false,
    isEvalSupported:false, useWorkerFetch:false, disableRange:true,
    disableStream:true, disableAutoFetch:true,
  });
  // PDF.js can leave its loading promise pending while waiting for a
  // password. Explicitly reject our admission gate rather than requiring UI.
  let blocked!: (error:Error)=>void;
  const reason = new Promise<never>((_ok,reject)=>{blocked=reject;});
  const limit = setTimeout(()=>{
    blocked(Error('PDF processing reached its time limit. Try a smaller complete text PDF.'));
    discardDecoder(decoder);
  },MAX_PDF_MS);
  task.onPassword = () => blocked(Error(ENCRYPTED));
  const bound = <T,>(phase:Promise<T>):Promise<T> => Promise.race([phase,reason]);
  const promise = bound(task.promise).then(pdf=>{elapsed('PDF open',t);return pdf;}).catch((err: unknown) => {
    const name = err instanceof Error ? err.name : '';
    if (name === 'PasswordException') {
      throw Error(ENCRYPTED);
    }
    if (['InvalidPDFException','FormatError','UnknownErrorException'].includes(name)) {
      throw Error('The PDF is damaged or has an unsupported format. Obtain a complete text PDF.');
    }
    throw err;
  });
  const close = () => {clearTimeout(limit);void task.destroy().catch(() => {});};
  return {promise,bound,close};
}

function supportedViewport(page: Page, pageNumber: number) {
  if (page.rotate !== 0) throw Error(`Page ${pageNumber}: rotated page layout requires manual review.`);
  const v = page.getViewport({scale:1});
  if (![v.width,v.height].every(n => Number.isFinite(n) && n > 0 && n <= MAX_PAGE_EDGE)) {
    throw Error(`Page ${pageNumber}: unsupported page dimensions.`);
  }
  return v;
}

const rasterOps = new Set([
  pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject,
  pdfjs.OPS.paintImageMaskXObject, pdfjs.OPS.paintImageMaskXObjectGroup,
  pdfjs.OPS.paintInlineImageXObjectGroup, pdfjs.OPS.paintImageXObjectRepeat,
  pdfjs.OPS.paintImageMaskXObjectRepeat, pdfjs.OPS.paintSolidColorImageMask,
]);

function maybeJoin(a:TextRun,b:TextRun): TextRun|null {
  const small = Math.min(a.height,b.height);
  const gap = b.x-a.right;
  if (Math.abs(a.baseline-b.baseline)>Math.max(0.65,small*0.09) ||
      Math.max(a.height,b.height)>small*1.15 ||
      gap < -small*0.12 || gap > small*0.85) return null;
  const space = gap > small*0.15 && !/\s$/.test(a.text) && !/^\s/.test(b.text) ? ' ' : '';
  return {...a, text:a.text+space+b.text, right:Math.max(a.right,b.right),
    y:Math.min(a.y,b.y), bottom:Math.max(a.bottom,b.bottom)};
}

export async function parsePdf(id:string,name:string,bytes:Uint8Array):Promise<Source>{
  checkedBytes(bytes);
  // Freeze the exact input snapshot before hashing/decoding. PDF.js transfers
  // the decoding copy, never the source bytes retained for inspection.
  const sourceBytes = bytes.slice();
  const hash = await sha256(sourceBytes);
  const {promise,bound,close} = startDocument(sourceBytes);
  try {
    const pdf = await promise;
    if (await bound(pdf.getPermissions()) !== null) throw Error(ENCRYPTED);
    if (!Number.isInteger(pdf.numPages) || pdf.numPages < 1 || pdf.numPages > MAX_PAGES) {
      throw Error('A PDF must have 1–50 pages for this demonstration.');
    }
    const extract=tick();
    const passages:Passage[] = [];
    let textUnits = 0;
    for (let n=1;n<=pdf.numPages;n++) {
      const p = await bound(pdf.getPage(n));
      try {
        const viewport = supportedViewport(p,n);
        const ops = await bound(p.getOperatorList({annotationMode:pdfjs.AnnotationMode.DISABLE}));
        if (ops.fnArray.length > MAX_OPERATORS_PER_PAGE) throw Error(`Page ${n}: document layout is too complex to review safely.`);
        // We cannot reliably infer whether a raster item is cosmetic or also
        // contains substantive evidence, even when a watermark is selectable.
        if (ops.fnArray.some(fn => rasterOps.has(fn))) {
          throw Error(`Page ${n}: image-backed content requires manual review. OCR is not supported; no pages were imported.`);
        }
        if (ops.fnArray.some((fn,i)=>fn===pdfjs.OPS.setTextRenderingMode &&
            Number(ops.argsArray[i]?.[0])>=3)) {
          throw Error(`Page ${n}: hidden or clipped text requires manual review; no pages were imported.`);
        }
        const text = await bound(p.getTextContent());
        if (text.items.length > MAX_ITEMS_PER_PAGE) throw Error(`Page ${n}: text layout exceeds the review limit.`);
        let line:TextRun|null = null;
        let index = 0;
        const emit = () => {
          if (!line) return;
          const {text,x,y,right,bottom} = line;
          line = null;
          if (text.trim()) passages.push({page:n,index:index++,text:text.trim(),
            box:[x/viewport.width,y/viewport.height,(right-x)/viewport.width,(bottom-y)/viewport.height]});
        };
        for (const item of text.items) {
          if (!('str' in item)) continue;
          textUnits += item.str.length;
          if (textUnits > MAX_TEXT_UNITS) throw Error('Selectable text exceeds the demonstration limit.');
          if (!item.str.trim()) {
            if (item.hasEOL) emit();
            else if (line && !/\s$/.test(line.text) && item.str.length) line.text += ' ';
            continue;
          }
          const t = pdfjs.Util.transform(viewport.transform,item.transform);
          if (item.dir!=='ltr' || !t.every(Number.isFinite) || Number(t[0])<=0 ||
              Math.abs(t[1])>0.01 || Math.abs(t[2])>0.01) {
            throw Error(`Page ${n}: rotated, skewed, or non-left-to-right text requires manual review.`);
          }
          const h = Math.hypot(t[2],t[3]);
          const style = text.styles[item.fontName];
          const a = style?.ascent ?? (style?.descent!==undefined ? 1+style.descent : 0.8);
          const x = t[4], y = t[5]-h*a, right = x+item.width, bottom = y+h;
          const tolerance = 2;
          if (![x,y,right,bottom].every(Number.isFinite) || h<=0 || item.width<=0 ||
              x < -tolerance || y < -tolerance || right > viewport.width+tolerance ||
              bottom > viewport.height+tolerance) {
            throw Error(`Page ${n}: text has unsupported or clipped page geometry; no pages were imported.`);
          }
          const run:TextRun = {text:item.str, x:Math.max(0,x), y:Math.max(0,y), right:Math.min(viewport.width,right),
            bottom:Math.min(viewport.height,bottom), height:h, baseline:t[5]};
          if (!(run.right>run.x && run.bottom>run.y)) throw Error(`Page ${n}: text is outside the visible page area.`);
          const joined:TextRun|null = line ? maybeJoin(line,run):null;
          if (joined) line=joined;
          else { emit(); line=run; }
          if (item.hasEOL) emit();
        }
        emit();
        if (!index) {
          throw Error(`Page ${n}: no selectable text found. Blank, image-only, and OCR-only pages cannot be qualified; no pages were imported.`);
        }
      } finally { p.cleanup(); }
    }
    elapsed('PDF index',extract);
    return {id,name,sha256:hash,bytes:sourceBytes,passages,pages:pdf.numPages};
  } finally { close(); }
}

const canvasGeneration = new WeakMap<HTMLCanvasElement,symbol>();
export async function renderPdf(source:Source,page:number,canvas:HTMLCanvasElement) {
  if (!Number.isSafeInteger(page) || page<1 || page>source.pages) throw Error('Invalid PDF page requested.');
  const generation = Symbol();
  canvasGeneration.set(canvas,generation);
  const {promise,bound,close} = startDocument(source.bytes);
  try {
    const pdf = await promise;
    if (await bound(pdf.getPermissions()) !== null) throw Error(ENCRYPTED);
    if (pdf.numPages!==source.pages) throw Error('The PDF page count no longer matches this source.');
    const p = await bound(pdf.getPage(page));
    try {
      const unit = supportedViewport(p,page);
      const scale = Math.min(1.6,MAX_CANVAS_EDGE/Math.max(unit.height,unit.width),Math.sqrt(MAX_CANVAS_PIXELS/(unit.height*unit.width)));
      const viewport = p.getViewport({scale});
      const staged = document.createElement('canvas');
      staged.width = Math.ceil(viewport.width); staged.height = Math.ceil(viewport.height);
      const stage = staged.getContext('2d');
      if (!stage) throw Error('Canvas unavailable.');
      const drawing=tick();
      await bound(p.render({canvasContext:stage,viewport,annotationMode:pdfjs.AnnotationMode.DISABLE}).promise);
      elapsed('PDF canvas render',drawing);
      if (canvasGeneration.get(canvas)!==generation) return;
      const context = canvas.getContext('2d');
      if (!context) throw Error('Canvas unavailable.');
      canvas.width=staged.width;canvas.height=staged.height;
      context.drawImage(staged,0,0);
    } finally { p.cleanup(); }
  } finally { close(); }
}
