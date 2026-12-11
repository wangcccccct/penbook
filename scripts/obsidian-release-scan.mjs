import {execFileSync,spawnSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=realpathSync(fileURLToPath(new URL('..',import.meta.url)));
if(process.argv.length!==3)throw Error('Usage: npm run lint:release -- <report-directory>');
const target=resolve(process.argv[2]),report=join(target,'obsidian-eslint.json');
if(existsSync(report)||existsSync(join(target,'summary.json')))throw Error('Choose a fresh directory for the release scan');
mkdirSync(target,{recursive:true});
const read=name=>JSON.parse(readFileSync(join(root,name),'utf8'));
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const manifest=read('manifest.json');
const lock=read('package-lock.json');
const tool=name=>read('node_modules/'+name+'/package.json').version;
const eslint=tool('eslint'),obsidian=tool('eslint-plugin-obsidianmd');
for(const [name,version] of [['eslint',eslint],['eslint-plugin-obsidianmd',obsidian]]){
  if(lock.packages['node_modules/'+name].version!==version)throw Error('Installed linter differs from lockfile: '+name);
}
const lint=spawnSync('npm',['--silent','run','lint','--','--format','json','--output-file',report],{
  cwd:root,stdio:'inherit',
});
if(lint.error)throw lint.error;
// Fail closed if lint itself did not complete; never treat an old report as a pass.
if((lint.status!==0&&lint.status!==1)||lint.signal||!existsSync(report))throw Error('ESLint did not finish the release scan');
const rows=JSON.parse(readFileSync(report,'utf8')).map(({filePath,messages,errorCount,warningCount})=>({
  file:relative(root,filePath),messages,errorCount,warningCount,
}));
const required=['LICENSE','manifest.json','package.json'];
for(const name of required){
  if(!rows.some(r=>r.file===name&&r.errorCount+r.warningCount===r.messages.length&&
    !r.messages.some(m=>m.ruleId===null)))throw Error('Official Obsidian lint did not scan '+name);
}
if(!rows.some(r=>r.file.startsWith('src/')))throw Error('Release lint did not scan plugin source');
const counts=Object.create(null);
let errors=0,warnings=0;
for(const file of rows){
  errors+=file.errorCount;warnings+=file.warningCount;
  for(const message of file.messages){
    const id=message.ruleId??'configuration';
    counts[id]=(counts[id]??0)+1;
  }
}
const summary={
  release:manifest.version,commit:git('rev-parse','HEAD'),
  clean:git('status','--porcelain','--untracked-files=no')==='',
  config:'obsidianmd.configs.recommended',eslint,obsidian,
  files:rows.length,required,errors,warnings,ruleCounts:counts,
};
writeFileSync(report,JSON.stringify(rows,null,2)+'\n');
writeFileSync(join(target,'summary.json'),JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify(summary));
if(process.env.GITHUB_STEP_SUMMARY)writeFileSync(process.env.GITHUB_STEP_SUMMARY,
  '### Official Obsidian release scan\n\n'+
  'Version `'+summary.release+'`, commit `'+summary.commit+'`, rule package `'+obsidian+'`.\n\n'+
  rows.length+' files including `LICENSE`, `manifest.json` and `package.json`: **'+errors+' errors**, **'+warnings+' warnings**.\n\n'+
  Object.entries(counts).map(([rule,count])=>'- `'+rule+'`: '+count+'\n').join(''),{flag:'a'});
process.exitCode=lint.status||Number(errors>0);
