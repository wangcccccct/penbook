import type {Point} from './model';
import type {ScratchTrace} from './scratch-gesture';

export type ExternalScratchClassifier=(points:readonly Point[],signal:AbortSignal)=>Promise<boolean>;

/** Only a safe coordinate-count/validity bound; do not classify the shape here. */
export function externalScratchTrace(source:readonly Point[],zoom:number):ScratchTrace|undefined {
  if(source.length===0||source.length>4096||!Number.isFinite(zoom)||zoom<=0)return;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  const points:Point[]=[];
  for(const [x,y,p] of source){
    if(!Number.isFinite(x)||!Number.isFinite(y))return;
    minX=Math.min(x,minX);minY=Math.min(y,minY);maxX=Math.max(x,maxX);maxY=Math.max(y,maxY);
    points.push([x,y,p]);
  }
  return {points,bounds:{minX,minY,maxX,maxY},tolerance:2/zoom};
}

/** Exactly one candidate per view. Authorize only a still-current positive result.
 * The caller saves the ordinary stroke before enqueueing and owns the local edit. */
export class PendingExternalScratch {
  private active?:AbortController;
  cancel(){const current=this.active;this.active=undefined;current?.abort();}
  enqueue(points:readonly Point[],classify:ExternalScratchClassifier,valid:()=>boolean,erase:()=>void){
    this.cancel();
    if(!valid())return;
    const controller=new AbortController();
    this.active=controller;
    void (async()=>{
      try{
        const scratch=await classify(points,controller.signal);
        if(this.active!==controller||controller.signal.aborted||scratch!==true||!valid())return;
        this.active=undefined;
        erase();
      }catch{/* Leave the already-committed ordinary stroke unchanged. */}
      finally{if(this.active===controller)this.active=undefined;}
    })();
  }
}
