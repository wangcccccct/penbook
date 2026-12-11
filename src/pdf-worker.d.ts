declare module 'penbook:pdf-workers' {
  export type WorkerAsset = 'display'|'indexed'|'android-display'|'android-indexed';
  export function createPDFWorkerBlob(kind:WorkerAsset):Blob;
}
