type HandleMark = {kind:'dot';radius:number}|{kind:'bar';width:number;height:number};
const cornerRadius=5,smallCornerRadius=3.5,barLength=14,barThickness=6,edgeDotRadius=3.5;

/** Compare against the normal handle sizes in CSS pixels. Output page
 * units for paintUI; selection and pointer hit geometry are unchanged. */
export function selectionHandleMark(w:number,h:number,zoom:number,x:number,y:number):HandleMark{
  if(x!==0&&y!==0){
    const short=Math.min(w,h)*zoom;
    return {kind:'dot',radius:(short+1e-7<6*cornerRadius?smallCornerRadius:cornerRadius)/zoom};
  }
  const side=x!==0?h:w;
  if(side*zoom+1e-7<4*barLength)return {kind:'dot',radius:edgeDotRadius/zoom};
  return {kind:'bar',width:(x===0?barLength:barThickness)/zoom,height:(x===0?barThickness:barLength)/zoom};
}
