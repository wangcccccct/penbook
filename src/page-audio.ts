export type AudioMime = 'audio/webm' | 'audio/ogg' | 'audio/mp4';
export type AudioRecording = { id: string; path: string; mime: AudioMime; durationMs: number; createdAt: number; bytes: number };
export type RecordingState = 'idle' | 'requesting' | 'recording' | 'stopping' | 'ready' | 'error';
export type AudioError = 'unsupported' | 'permission' | 'capture' | 'empty' | 'too-large' | 'timeout';
type MediaOptions = { request: () => Promise<MediaStream>; make: (stream: MediaStream, mime: string) => MediaRecorder; supports: (mime: string) => boolean; now: () => number; clock: () => number; maxMs?: number; maxBytes?: number; timers: Pick<Window, 'setTimeout' | 'clearTimeout'> };
type Run = { stream?: MediaStream; recorder?: MediaRecorder; timer?: number; cleanup?: () => void; started?: number; elapsed?: number; bytes: number; chunks: Blob[]; requestedType?: AudioMime };
export const PAGE_AUDIO_MAX_BYTES = 32 * 1024 * 1024;
export const PAGE_AUDIO_MAX_MS = 15 * 60 * 1000;
const codecs = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'] as const;
const extensions = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a' } as const;
const uid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function mimeOf(s?: string): AudioMime | undefined {
 const value = s?.split(';')[0].trim().toLowerCase();
 if (value === 'audio/webm' || value === 'audio/ogg' || value === 'audio/mp4') return value;
}
export function readAudioRecording(value: unknown): AudioRecording | undefined {
 if (!value || typeof value !== 'object') return;
 const {id,path,mime,durationMs,createdAt,bytes} = value as Partial<AudioRecording>;
 if (typeof id !== 'string' || !uid.test(id) || typeof mime !== 'string' || mime !== mimeOf(mime)
   || path !== `Penbook Audio/${id}.${extensions[mime]}` || typeof durationMs !== 'number'
   || !Number.isInteger(durationMs) || durationMs <= 0 || durationMs > PAGE_AUDIO_MAX_MS
   || typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes <= 0 || bytes > PAGE_AUDIO_MAX_BYTES
   || typeof createdAt !== 'number' || !Number.isInteger(createdAt) || createdAt <= 0 || createdAt > 8.64e15) return;
 return {id,path,mime,durationMs,createdAt,bytes};
}
export function draftAudioRecord(id: string, blob: Blob, durationMs: number, createdAt: number): AudioRecording | undefined {
 const mime = mimeOf(blob.type);
 if (mime) return readAudioRecording({id,path:`Penbook Audio/${id}.${extensions[mime]}`,mime,durationMs,createdAt,bytes:blob.size});
}
/** A fresh host realm per view. Call start only as a direct Record command. */
export type AudioWindow=Window & {MediaRecorder?:typeof MediaRecorder;Date:DateConstructor;URL:typeof URL};
export function audioMediaOptions(w: AudioWindow): MediaOptions | undefined {
 const Recorder=w.MediaRecorder;
 if (!w.navigator.mediaDevices?.getUserMedia || !Recorder) return;
 return { request: () => w.navigator.mediaDevices.getUserMedia({audio:true,video:false}), make: (s, mimeType) => new Recorder(s,{mimeType,audioBitsPerSecond:64000}), supports: m => Recorder.isTypeSupported(m), now: () => w.Date.now(), clock: () => w.performance.now(), timers:w };
}
export class PageRecorder {
 state: RecordingState = 'idle';
 error?: AudioError;
 ready?: { blob: Blob; durationMs: number; createdAt: number };
 private run?: Run;
 constructor(private readonly env: MediaOptions, private readonly listener: (state: RecordingState) => void) {}
 private change(state: RecordingState) { this.state=state; this.listener(state); }
 get elapsedMs() {
  const r=this.run;
  return r?.elapsed ?? (r?.started===undefined ? (this.ready?.durationMs ?? 0) : Math.max(0, Math.floor(this.env.clock()-r.started)));
 }
 private disposeRun(r: Run) {
  if(r.timer!==undefined) this.env.timers.clearTimeout(r.timer);
  r.cleanup?.();
  if(r.recorder && r.recorder.state!=='inactive') {try {r.recorder.stop();} catch { /* stream still stopped below */ }}
  for(const t of r.stream?.getTracks() ?? []) t.stop();
  r.chunks.length=0;
 }
 private fail(r: Run, error: AudioError) {
  if(this.run!==r) return;
  this.run=undefined; this.disposeRun(r); this.error=error; this.change('error');
 }
 cancel() {
  const r=this.run; this.run=undefined;
  if(r) this.disposeRun(r);
  this.ready=undefined; this.error=undefined;
  if(this.state!=='idle') this.change('idle');
 }
 async start() {
  if(this.run || this.ready) return;
  const r:Run={bytes:0,chunks:[]}; this.run=r; this.error=undefined;
  const offers=codecs.filter(m => this.env.supports(m));
  if(!offers.length) {this.fail(r,'unsupported');return}
  this.change('requesting');
  if(this.run!==r) return;
  try { r.stream=await this.env.request(); }
  catch { this.fail(r,'permission'); return; }
  if(this.run!==r) {this.disposeRun(r);return}
  for(const offer of offers) {
   try {r.recorder=this.env.make(r.stream,offer);r.requestedType=mimeOf(offer);break;}
   catch { /* try a supported alternative */ }
  }
  const media=r.recorder;
  if(!media) {this.fail(r,'unsupported');return}
  const maxBytes=Math.min(this.env.maxBytes??PAGE_AUDIO_MAX_BYTES,PAGE_AUDIO_MAX_BYTES);
  const maxMs=Math.min(this.env.maxMs??PAGE_AUDIO_MAX_MS,PAGE_AUDIO_MAX_MS);
  const onData=(e:BlobEvent) => {
   const part=e.data;
   if(this.run!==r || !part.size) return;
   if(r.bytes+part.size>maxBytes) {this.fail(r,'too-large');return}
   const mime=mimeOf(part.type);
   if(part.type && mime!==r.requestedType) {this.fail(r,'capture');return}
   r.bytes+=part.size;r.chunks.push(part);
  };
  const onStop=()=> {
   if(this.run!==r) return;
   if(this.state!=='stopping') {this.fail(r,'capture');return}
   const mime=mimeOf(media.mimeType)??r.requestedType;
   if(!mime || mime!==r.requestedType) {this.fail(r,'capture');return}
   if(r.bytes===0 || !r.elapsed) {this.fail(r,'empty');return}
   const blob=new Blob(r.chunks,{type:mime});
   this.run=undefined; this.disposeRun(r);
   this.ready={blob,durationMs:r.elapsed,createdAt:this.env.now()};
   this.change('ready');
  };
  const onError=()=>this.fail(r,'capture');
  const tracks=r.stream.getAudioTracks();
  if(!tracks.length || tracks.every(t=>t.readyState==='ended')) {this.fail(r,'capture');return}
  media.addEventListener('dataavailable',onData);
  media.addEventListener('stop',onStop);
  media.addEventListener('error',onError);
  for(const t of tracks) t.addEventListener('ended',onError);
  r.cleanup=()=>{
   media.removeEventListener('dataavailable',onData);
   media.removeEventListener('stop',onStop);
   media.removeEventListener('error',onError);
   for(const t of tracks) t.removeEventListener('ended',onError);
  };
  try {media.start(1000)}
  catch {this.fail(r,'capture');return}
  r.started=this.env.clock();
  r.timer=this.env.timers.setTimeout(()=>this.stop(),maxMs);
  this.change('recording');
 }
 stop() {
  const r=this.run, media=r?.recorder;
  if(this.state!=='recording' || !r || !media) return;
  r.elapsed=Math.min(PAGE_AUDIO_MAX_MS,this.elapsedMs);
  if(r.timer!==undefined) this.env.timers.clearTimeout(r.timer);
  this.change('stopping');
  if(this.run!==r) return;
  r.timer=this.env.timers.setTimeout(()=>this.fail(r,'timeout'),3000);
  try {media.stop()}
  catch {this.fail(r,'capture');return}
  // The spec queues the last dataavailable + stop events. Release source now so an
  // engine that loses those events cannot keep the microphone live.
  for(const t of r.stream?.getTracks()??[]) t.stop();
 }
}
export async function hasAudioSignature(blob:Blob, mime:AudioMime) {
 const a=new Uint8Array(await blob.slice(0,12).arrayBuffer());
 if(mime==='audio/webm') return a[0]===26 && a[1]===69 && a[2]===223 && a[3]===163;
 if(mime==='audio/ogg') return a[0]===79 && a[1]===103 && a[2]===103 && a[3]===83;
 return a[4]===102 && a[5]===116 && a[6]===121 && a[7]===112;
}
/** Verifies metadata before any local file read; GUI invokes only on explicit Play. */
export async function readForLocalPlayback(value: unknown, readExactVaultFile:(path:string,expectedBytes:number)=>Promise<ArrayBuffer | undefined>):Promise<Blob|undefined> {
 const recording=readAudioRecording(value);
 if(!recording) return;
 const data=await readExactVaultFile(recording.path,recording.bytes);
 if(!data || data.byteLength!==recording.bytes) return;
 const blob=new Blob([data],{type:recording.mime});
 if(await hasAudioSignature(blob,recording.mime)) return blob;
}
