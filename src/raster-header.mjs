// Read dimensions without invoking the browser image decoder.
export const MAX_IMAGE_HEADER=256*1024;
export function rasterDimensions(b){
 const d=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=(p,l=false)=>d.getUint16(p,l),u32=(p,l=false)=>d.getUint32(p,l);
 const s=(p,c)=>[...c].every((ch,i)=>b[p+i]===ch.charCodeAt(0));
 const valid=(w,h)=>Number.isSafeInteger(w)&&Number.isSafeInteger(h)&&w>0&&h>0?[w,h]:null;
 if(b.length>=24&&u32(0)===0x89504e47&&u32(4)===0x0d0a1a0a&&s(12,'IHDR'))return valid(u32(16),u32(20));
 if(b.length>=10&&(s(0,'GIF87a')||s(0,'GIF89a')))return valid(u16(6,true),u16(8,true));
 if(b.length>=30&&s(0,'RIFF')&&s(8,'WEBP')){
  if(s(12,'VP8X'))return valid(1+b[24]+b[25]*256+b[26]*65536,1+b[27]+b[28]*256+b[29]*65536);
  if(s(12,'VP8L')&&b[20]===0x2f)return valid(1+(b[21]|(b[22]&63)<<8),1+((b[22]>>6)|b[23]<<2|(b[24]&15)<<10));
  if(s(12,'VP8 ')&&b[23]===0x9d&&b[24]===1&&b[25]===0x2a)return valid(u16(26,true)&16383,u16(28,true)&16383);
 }
 if(b.length>=26&&s(0,'BM')){
  const header=u32(14,true);if(header===12)return valid(u16(18,true),u16(20,true));
  if(header>=40)return valid(d.getInt32(18,true),Math.abs(d.getInt32(22,true)));
 }
 if(b[0]===255&&b[1]===216){
  const frames=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
  for(let p=2;p+5<b.length;){
   if(b[p++]!==255)return null;while(b[p]===255)p++;
   const marker=b[p++];if(marker===0xda||marker===0xd9||p+2>b.length)return null;
   const len=u16(p);if(len<2||p+len>b.length)return null;
   if(frames.has(marker))return len>=8?valid(u16(p+5),u16(p+3)):null;
   p+=len;
  }
 }
 return null;
}
