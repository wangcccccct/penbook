/** Build only from Penbook file paths; no vault directory walk or file reads. */
export function libraryFolderIndex<T extends {path:string}>(files:readonly T[]){
  const exact=new Map<string,T[]>(),tree=new Map<string,T[]>();
  const add=(map:Map<string,T[]>,key:string,file:T)=>{
    const list=map.get(key);if(list)list.push(file);else map.set(key,[file]);
  };
  for(const file of files){
    const path=file.path,slash=path.lastIndexOf('/'),folder=slash<0?'':path.slice(0,slash);
    add(exact,folder,file);
    // Index each shared ancestor at segment boundaries (A never matches AB).
    for(let end=slash;end>=0;end=path.lastIndexOf('/',end-1)){
      add(tree,path.slice(0,end),file);
      if(end===0)break;
    }
  }
  const collate=new Intl.Collator(undefined,{sensitivity:'base',numeric:true});
  const folders=[...tree.keys()].filter(path=>path!=='').sort((a,b)=>collate.compare(a,b)||a.localeCompare(b));
  if(exact.has(''))folders.unshift('');
  return {
    folders,
    candidates(folder:string|undefined,descendants:boolean):readonly T[]{
      if(folder===undefined||folder===''&&descendants)return files;
      return (descendants?tree:exact).get(folder)??[];
    },
  };
}
