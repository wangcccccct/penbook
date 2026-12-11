import {t} from './i18n';
import {draftAudioRecord,hasAudioSignature,readAudioRecording,readForLocalPlayback,type AudioRecording,type PageRecorder} from './page-audio';

export const PAGE_AUDIO_MAX_RECORDINGS=64;
export type PageAudioTarget = { id: string; locked?: boolean; audio?: AudioRecording[] };
export function pageRecordings(page: PageAudioTarget): AudioRecording[] {
 if (!Array.isArray(page.audio)) return [];
 const found=new Set<string>();
 return page.audio.slice(0,PAGE_AUDIO_MAX_RECORDINGS).flatMap(value => {
  const ref=readAudioRecording(value);
  if(!ref || found.has(ref.id)) return [];
  found.add(ref.id); return [ref];
 });
}
type AudioAdapter={
 current:()=>PageAudioTarget|undefined;
 id:()=>string;
 /** Must create exclusively, with no overwriting or editing an existing attachment. */
 create:(path:string,data:ArrayBuffer)=>Promise<void>;
 read:(path:string,bytes:number)=>Promise<ArrayBuffer|undefined>;
 /** Commit this metadata to the same live page in one undo/save (synchronizes to host). */
 attach:(page:PageAudioTarget,ref:AudioRecording)=>void;
};
/** No host APIs or I/O calls until Recording or Play are expressly invoked. */
export class PageAudioSession {
 private target?:PageAudioTarget;
 private playbackEpoch=0;
 private saving=false;
 constructor(readonly recorder:PageRecorder,private readonly io:AudioAdapter){}
 async record() {
  if(this.recorder.state==='error') this.target=undefined;
  const page=this.io.current();
  if(!page || this.target || page.locked || pageRecordings(page).length>=PAGE_AUDIO_MAX_RECORDINGS) return;
  this.target=page;
  await this.recorder.start();
  if(this.recorder.state==='error' && this.target===page) this.target=undefined;
 }
 stop(){this.recorder.stop();}
 detach(){
  this.target=undefined;
  this.playbackEpoch++;
  this.recorder.cancel();
 }
 async save():Promise<AudioRecording|undefined>{
  const draft=this.recorder.ready,page=this.target;
  const current=()=>!!page&&this.target===page&&this.io.current()===page&&!page.locked;
  if(!draft || !page || !current() || this.saving)return;
  this.saving=true;
  try{
   const ref=draftAudioRecord(this.io.id(),draft.blob,draft.durationMs,draft.createdAt);
   if(!ref || !await hasAudioSignature(draft.blob,ref.mime))throw Error(t("录音格式无效，未保存。"));
   const data=await draft.blob.arrayBuffer();
   if(!current()||pageRecordings(page).length>=PAGE_AUDIO_MAX_RECORDINGS)return;
   await this.io.create(ref.path,data);
   // Switching may have occurred while the exclusive write completed. Do not
   // attach to the new page; retain the independently saved file and show its
   // exact path rather than deleting or silently concealing it.
   if(!current())throw Error(t("录音文件已保存；页面已切换，没有添加到页面：{0}",ref.path));
   try {this.io.attach(page,ref)} catch(error) {
    throw Error(t("录音文件已保存，但未能添加到页面：{0}",ref.path),{cause:error});
   }
   this.detach();
   return ref;
  }finally{this.saving=false;}
 }
 stopPlayback(){this.playbackEpoch++;}
 async loadForPlayback(recordingId:string){
  const page=this.io.current(),epoch=++this.playbackEpoch;
  if(!page)return;
  const ref=pageRecordings(page).find(r=>r.id===recordingId);
  const blob=await readForLocalPlayback(ref,(path,bytes)=>this.io.read(path,bytes));
  if(epoch===this.playbackEpoch&&this.io.current()===page)return blob;
 }
}
