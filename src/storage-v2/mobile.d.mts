import type {DataAdapter} from 'obsidian';
import type {Store,ByteSource} from './bridge';
import type {Notebook,Resource} from '../model';
export const mobileHooks:{snapshotStub():null;pendingPage():null;sourceFor(r:Resource):ByteSource|undefined;pageSearchText():string};
export function mobileStore(adapter:DataAdapter):{openDoc(path:string):Promise<Store>;createDoc(path:string,b:Notebook):Promise<void>;fileSource(path:string):Promise<ByteSource>;blobSource(b:Blob):ByteSource};
export function readMobile(adapter:DataAdapter,path:string):Promise<Uint8Array>;
