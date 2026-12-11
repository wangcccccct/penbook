import {t} from './i18n';
// Fixed categories only; never collect paths, object IDs, text, coordinates or raw exceptions.
export const issueLabels={get erase(){return t("擦除区域几何运算失败，原笔迹已保留");},get clip(){return t("未能生成擦除裁剪区域");},get split(){return t("未能拆分剩余笔迹，已保留原件");},get worker(){return t("擦除后台任务失败");}} as const;
export type Issue=keyof typeof issueLabels;
export type Counts=Partial<Record<Issue,number>>;
export class IssueCounts{
  private counts:Counts={};
  add(issue:Issue,n=1){if(Number.isFinite(n)&&n>0)this.counts[issue]=Math.min(Number.MAX_SAFE_INTEGER,(this.counts[issue]??0)+Math.floor(n));}
  absorb(source:Counts){for(const key of Object.keys(issueLabels) as Issue[]){const n=source[key];if(n)this.add(key,n);}}
  snapshot():Counts{return {...this.counts};}
  drain():Counts{const value=this.counts;this.counts={};return value;}
  report(version:string){return JSON.stringify({plugin:'Penbook',version,counts:this.snapshot()},null,2);}
}
export const issues=new IssueCounts();
