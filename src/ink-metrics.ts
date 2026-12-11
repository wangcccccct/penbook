import {t} from './i18n';
// Opt-in, per view and memory-only. No coordinates, note content, IDs or paths.
class WindowSamples {
  private readonly data:number[]=[];private next=0;
  push(value:number){if(value<0||!Number.isFinite(value))return;this.data[this.next]=value;this.next=(this.next+1)%120;}
  percentile(f:number){if(!this.data.length)return '—';const sorted=[...this.data].sort((a,b)=>a-b);return sorted[Math.ceil(f*sorted.length)-1].toFixed(1);}
}
export class InkMetrics {
  packets=0;samples=0;frames=0;
  readonly delay=new WindowSamples();readonly draw=new WindowSamples();
  packet(samples:number){this.packets++;this.samples+=samples;}
  submitted(eventTime:number,start:number,end:number){this.frames++;this.delay.push(end-eventTime);this.draw.push(end-start);}
  summary(){return t("笔输入 {0} 包 / {1} 点 · 预览 {2} 帧 · 输入至提交 P50/P95 {3}/{4} ms · 绘制 P95 {5} ms",this.packets,this.samples,this.frames,this.delay.percentile(.5),this.delay.percentile(.95),this.draw.percentile(.95));}
}
