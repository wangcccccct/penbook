import { Item } from './model';

export function tableSize(o: Item) {
  const count=(value:number|undefined,fallback:number,max:number)=>Number.isFinite(value)?Math.max(1,Math.min(max,Math.floor(value!))):fallback;
  return { rows:count(o.rows,4,50), columns:count(o.columns,3,30) };
}
export function tableCells(o: Item, rows=tableSize(o).rows, columns=tableSize(o).columns):string[][] {
  return Array.from({length:rows},(_,r)=>Array.from({length:columns},(_,c)=>o.cells?.[r]?.[c]??''));
}
export interface TextRow {text:string;start:number;end:number}
export function wrapTextRows(text:string,width:number,measure:(text:string)=>number):TextRow[] {
  const rows:TextRow[]=[];let offset=0;
  for(const paragraph of text.split('\n')){
    let line='',start=offset;
    for(const character of paragraph){
      if(line&&measure(line+character)>width){rows.push({text:line,start,end:offset});line='';start=offset;}
      line+=character;offset+=character.length;
    }
    rows.push({text:line,start,end:offset});offset++;
  }
  return rows;
}
export function wrapText(text:string,width:number,measure:(text:string)=>number):string[] {
  return wrapTextRows(text,width,measure).map(row=>row.text);
}
