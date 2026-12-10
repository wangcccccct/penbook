export interface PdfVectorScene {weight:number}
export interface PdfVectorPlacement {scene:PdfVectorScene;viewport:{width:number;height:number;transform:number[]};crop:{x:number;y:number;w:number;h:number}}
export function pdfVectorScene(ops:Record<string,number>,list:{fnArray:number[];argsArray:unknown[]},objects:{get(id:string):unknown},options?:{excluded?:string[];images?:Map<unknown,string>}):PdfVectorScene|null;
export function pdfVectorMarkup(scene:PdfVectorScene,prefix:string,viewport:PdfVectorPlacement['viewport'],crop:PdfVectorPlacement['crop'],width:number,height:number):string;
export function pdfImageRGBA(source:{width:number;height:number;kind?:number;data?:Uint8Array|Uint8ClampedArray}):Uint8ClampedArray|null;
