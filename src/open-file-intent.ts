/** One short-lived ticket for a verified user opening a single Penbook file.
 * No workspace restore listeners, background file scans or keyboard input capture. */
const TTL_MS=1500;
type OpenPath=string|{path:string};
const asPath=(file:OpenPath)=>typeof file==='string'?file:file.path;
function possiblePath(path:unknown):path is string{
  if(typeof path!=='string'||!path||path!==path.trim()||!/\.penbook$/i.test(path)||
    path.startsWith('/')||path.includes('\\')||/^[a-z][a-z0-9+.-]*:/i.test(path))return false;
  for(const c of path)if(c.charCodeAt(0)<32||c.charCodeAt(0)===127)return false;
  return path.split('/').every(p=>p);
}
function penbookPath(path:unknown):path is string{
  return possiblePath(path)&&path.split('/').every(p=>p!=='.'&&p!=='..');
}

type Ticket={path:string;when:number;scope?:Document};
export class OpenFileIntent{
  private ticket?:Ticket;
  constructor(private readonly clock=()=>performance.now()){}
  mark(file:OpenPath,scope?:Document):boolean{
    const path=asPath(file),when=this.clock();
    if(!penbookPath(path)||!Number.isFinite(when))return false;
    this.ticket={path,when,scope};return true;
  }
  consume(file:OpenPath,scope?:Document):boolean{
    const ticket=this.ticket;if(!ticket)return false;
    const elapsed=this.clock()-ticket.when;
    if(!Number.isFinite(elapsed)||elapsed<0||elapsed>TTL_MS){this.ticket=undefined;return false;}
    if(ticket.path!==asPath(file)||(ticket.scope&&ticket.scope!==scope))return false;
    this.ticket=undefined;return true;
  }
  clear(scope?:Document){if(!scope||this.ticket?.scope===scope)this.ticket=undefined;}
}

export interface OpenIntentResolver{
  /** Exact canonical vault path via Vault.getFileByPath, never a file enumeration. */
  file(path:string):OpenPath|null|undefined;
  /** Optional: resolve a rendered internal link using a verified source note. */
  link?(link:string,anchor:Element):OpenPath|null|undefined;
  /** Optional check of already-open Penbook views. */
  eligible?(path:string):boolean;
}

function linkCandidate(anchor:Element,resolver:OpenIntentResolver):OpenPath|null|undefined{
  const data=anchor.getAttribute('data-href'),raw=data??anchor.getAttribute('href');if(!raw)return;
  const base=raw.split('#',1)[0];if(!possiblePath(base))return;
  const resolve=(hint:string)=>resolver.link?.(hint,anchor)??(penbookPath(hint)?resolver.file(hint):undefined);
  const first=resolve(base);
  if(data!==null||!base.includes('%'))return first;
  // Native href can be percent-encoded. If both interpretations are valid but
  // differ, do not guess which file the host will open.
  let decoded:string;
  try{decoded=decodeURIComponent(base);}catch{return first;}
  if(!possiblePath(decoded))return first;
  const second=decoded===base?first:resolve(decoded);
  if(first&&second&&asPath(first)!==asPath(second))return;
  return first??second;
}
export function installOpenFileIntents(doc:Document,intent:OpenFileIntent,resolver:OpenIntentResolver):()=>void{
  const observe=(event:MouseEvent)=>{
    if(!event.isTrusted||event.defaultPrevented||event.altKey||event.shiftKey||
      (event.type==='click'?event.button!==0:event.type!=='auxclick'||event.button!==1))return;
    const target=event.target;
    if(!target||!('nodeType' in target)||target.nodeType!==1)return;
    const el=target as Element;
    if(el.closest('[contenteditable]:not([contenteditable=false]), input, textarea, button, [role=textbox], [aria-disabled=true]'))return;
    try{
      let file:OpenPath|null|undefined;
      const fileRow=el.closest('.nav-file-title[data-path]');
      if(fileRow?.closest('.nav-files-container, .workspace-leaf-content[data-type="file-explorer"]')){
        const path=fileRow.getAttribute('data-path');if(!penbookPath(path))return;
        file=resolver.file(path);
        if(!file||asPath(file)!==path)return;
      }else{
        const anchor=el.closest('a.internal-link:not(.is-unresolved)');
        if(!anchor?.closest('.markdown-preview-view'))return;
        file=linkCandidate(anchor,resolver);
      }
      if(file&&penbookPath(asPath(file))&&(resolver.eligible?.(asPath(file))??true))intent.mark(file,doc);
    }catch{/* Host markup/resolution differences fail closed, not as a host error. */}
  };
  doc.addEventListener('click',observe,{capture:true,passive:true});
  doc.addEventListener('auxclick',observe,{capture:true,passive:true});
  return ()=>{doc.removeEventListener('click',observe,true);doc.removeEventListener('auxclick',observe,true);intent.clear(doc);};
}
