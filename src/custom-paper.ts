import {t} from './i18n';
import {PDFDocument,PDFName} from 'pdf-lib';
import {encode,newBook,newPage,uid,type Notebook} from './model';

export const CUSTOM_PAPER_FOLDER='Penbook 自定义纸张';
export const CUSTOM_PAPER_BYTES=8*1024*1024;
export const CUSTOM_PAPER_FILE_LIMIT=12*1024*1024;
export const CUSTOM_PAPER_LIMIT=128;
export type PaperAsset='pdf'|'image';
export type OwnedPaper=Notebook&{customPaper:{v:1;id:string;type:PaperAsset}};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MATCH=/^([a-f0-9-]{36})--([ip])--(.+)\.penbook$/u;
export function paperCandidate(name:string){
 const match=MATCH.exec(name);
 if(!match||!UUID.test(match[1]))return;
 return {id:match[1],type:match[2]==='p'?'pdf' as const:'image' as const,name:match[3]};
}
// Gallery-owned filenames are reserved only as immediate children of its dedicated folder.
export function isCustomPaperPath(path:string):boolean{
 const slash=path.lastIndexOf('/');
 return slash!==-1&&path.slice(0,slash)===CUSTOM_PAPER_FOLDER&&!!paperCandidate(path.slice(slash+1));
}
export function renamedPaperFileName(id:string,type:PaperAsset,title:string){
 if(!UUID.test(id)||(type!=='pdf'&&type!=='image'))throw Error(t("不是受管理的图库纸张。"));
 const slug=title.replace(/[\\/:*?"<>|]/g,'-').replace(/\s+/g,' ').trim();
 if(!slug||slug.length>70||slug==='.'||slug==='..')throw Error(t("请输入 1–70 个字符的有效模板名称。"));
 return `${id}--${type==='pdf'?'p':'i'}--${slug}.penbook`;
}
export function paperFileName(book:OwnedPaper){return renamedPaperFileName(book.customPaper.id,book.customPaper.type,book.title);}
export function ownedPaper(value:Notebook,id:string,type:PaperAsset):value is OwnedPaper{
 const marker=Reflect.get(value,'customPaper') as unknown;
 if(!marker||typeof marker!=='object'||!('id' in marker)||!('v' in marker)||!('type' in marker)
  ||marker.id!==id||marker.v!==1||marker.type!==type||value.pages.length!==1)return false;
 const p=value.pages[0],bg=p.background;
 if(!bg||p.items.length||p.ocr||p.pdfText||p.audio?.length||p.tags.length||p.pdfLinks?.length||p.pdfBookmarks?.length||p.title||p.outline
   ||Object.keys(value.resources).length!==1)return false;
 const r=value.resources[bg.resource];
 return !!r&&r.type===type&&(type==='pdf'?bg.page===0:bg.page===undefined)&&r.data.length<=Math.ceil(CUSTOM_PAPER_BYTES*4/3)+4;
}
function safeSize(width:number,height:number){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<10||height<10||width>10000||height>10000)throw Error(t("尺寸不在支持范围内。"));
}
const n32=(a:Uint8Array,i:number)=>new DataView(a.buffer,a.byteOffset,a.byteLength).getUint32(i);
function png(bytes:Uint8Array){
 if(bytes.length<33||n32(bytes,0)!==0x89504e47||n32(bytes,4)!==0x0d0a1a0a||n32(bytes,8)!==13||n32(bytes,12)!==0x49484452)return;
 return {mime:'image/png',width:n32(bytes,16),height:n32(bytes,20)};
}
function jpeg(bytes:Uint8Array){
 if(bytes[0]!==255||bytes[1]!==216)return;
 let i=2;
 while(i<bytes.length){
  if(bytes[i++]!==255)return;
  while(bytes[i]===255)i++;
  const kind=bytes[i++];
  if(kind===217||kind===218||i+2>=bytes.length)return;
  const n=bytes[i]*256+bytes[i+1];
  if(n<2||i+n>bytes.length)return;
  if([192,193,194].includes(kind)&&n>=7)return {mime:'image/jpeg',width:bytes[i+5]*256+bytes[i+6],height:bytes[i+3]*256+bytes[i+4]};
  i+=n;
 }
}
function pdfHeader(bytes:Uint8Array){return bytes.length>=5&&bytes[0]===37&&bytes[1]===80&&bytes[2]===68&&bytes[3]===70&&bytes[4]===45;}
const remove=['Annots','AA','Metadata','PieceInfo','AF','PresSteps','StructParents'];
/** Imports only the user-chosen page-one background. No rasterization, private notebook copy, or raw multi-page file. */
export async function makeCustomPaper(file:Pick<File,'size'|'arrayBuffer'>,name:string,validateImage:(blob:Blob)=>Promise<{width:number;height:number}>,signal?:AbortSignal):Promise<OwnedPaper>{
 if(file.size<=0||file.size>CUSTOM_PAPER_BYTES)throw Error(t("文件必须小于或等于 8 MiB。"));
 const title=name.trim();if(!title||title.length>70)throw Error(t("请输入 1–70 个字符的名称。"));
 signal?.throwIfAborted();
 const data=new Uint8Array(await file.arrayBuffer());
 if(data.byteLength!==file.size||data.byteLength>CUSTOM_PAPER_BYTES)throw Error(t("文件大小已变更。"));
 signal?.throwIfAborted();
 const book=newBook(title,'blank'),p=newPage('blank'),resource=uid();
 let type:PaperAsset,bytes:Uint8Array,mime:string,width:number,height:number;
 if(pdfHeader(data)){
  const source=await PDFDocument.load(data,{updateMetadata:false});
  if(source.isEncrypted||source.getPageCount()<1||source.getPageCount()>500)throw Error(t("仅支持 1–500 页、未加密且不超过 8 MiB 的 PDF。"));
  const page=source.getPage(0),rotation=((page.getRotation().angle%360)+360)%360,{width:w,height:h}=page.getCropBox();
  if(rotation%90)throw Error(t("不支持该 PDF 的旋转角度。"));
  [width,height]=rotation%180?[h,w]:[w,h];safeSize(width,height);
  for(const k of remove)page.node.delete(PDFName.of(k));
  const out=await PDFDocument.create({updateMetadata:false});const [copied]=await out.copyPages(source,[0]);out.addPage(copied);
  bytes=await out.save({useObjectStreams:true,addDefaultPage:false,updateFieldAppearances:false});
  mime='application/pdf';type='pdf';
 }else{
  const image=png(data)??jpeg(data);if(!image)throw Error(t("仅支持 PNG、JPEG 或 PDF。"));
  safeSize(image.width,image.height);
  if(image.width*image.height>12_000_000)throw Error(t("图片上限为 1200 万像素。"));
  const part=await validateImage(new Blob([data],{type:image.mime}));width=part.width;height=part.height;safeSize(width,height);
  if(width*height>12_000_000)throw Error(t("图片上限为 1200 万像素。"));
  mime=image.mime;type='image';bytes=data;
 }
 signal?.throwIfAborted();
 if(bytes.byteLength>CUSTOM_PAPER_BYTES)throw Error(t("第一页的独立纸张资源超过 8 MiB。"));
 [p.width,p.height]=[width,height];
 p.background=type==='pdf'?{resource,page:0}:{resource};
 book.pages=[p];book.resources[resource]={name:type==='pdf'?'纸张.pdf':mime==='image/png'?'纸张.png':'纸张.jpg',type,mime,data:encode(bytes)};
 return {...book,customPaper:{v:1,id:uid(),type}};
}
