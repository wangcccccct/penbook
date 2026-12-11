import type {DataAdapter} from 'obsidian';
import type {Store,ByteSource} from './bridge';
import type {Notebook,Resource} from '../model';
export const mobileHooks:{snapshotStub(p:import('../model').Page):import('../model').Page|null;pendingPage(p:import('../model').Page):unknown;sourceFor(r:Resource):ByteSource|undefined;pageSearchText(p:import('../model').Page):string};
export function mobileStore(adapter:DataAdapter,realm?: Window,options?:{iOS?:boolean;android?:boolean}):{formatOf(path:string):Promise<'v1'|'v2'>;openDoc(path:string):Promise<Store>;openDoc(path:string,checkFormat:true):Promise<Store|null>;readMetadata(path:string):Promise<Notebook|null>;createDoc(path:string,b:Notebook):Promise<void>;fileSource(path:string):Promise<ByteSource>;blobSource(b:Blob):ByteSource};
