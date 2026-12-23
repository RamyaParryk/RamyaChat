const fs = require('node:fs'), path = require('node:path');
const mode = process.argv[2];
if (!['--check','--apply','--install'].includes(mode)) throw Error('Use --check or --apply');
const root = mode === '--install' ? path.resolve(__dirname,'..') : process.cwd();
process.chdir(root);
const read = f => fs.readFileSync(f,'utf8');
const pkg = JSON.parse(read('package.json'));
if (pkg.name !== 'ramyachat') throw Error('Run in RamyaChat root');
const script = 'scripts/ramya-callkeep-25.cjs';
const hook = 'node '+script+' --install';
const dir = 'node_modules/react-native-callkeep/';
const java = dir+'android/src/main/java/io/wazo/callkeep/RNCallKeepModule.java';
const version = JSON.parse(read(dir+'package.json')).version;
if (version !== '4.3.16') {
  if(mode==='--install'){ console.warn('CallKeep '+version+' unpatched. Recheck native exports.');process.exit(0); }
  throw Error('Expected CallKeep 4.3.16');
}
let source=read(java);
const original=source;
for(const name of ['displayIncomingCall','startCall']){
  const short='public void '+name+'(String uuid, String number, String callerName) {';
  const full=short.replace(') {',', boolean hasVideo) {');
  const annotation='    @ReactMethod\n    ';
  const normalized=source.replaceAll('\r\n','\n');
  if(!normalized.includes(annotation+full)||!normalized.includes(short)) throw Error('Unexpected source: '+name);
  source=source.replace('    @ReactMethod'+(source.includes('\r\n')?'\r\n':'\n')+'    '+short,'    '+short);
}
const exportsList=Array.from(source.matchAll(/@ReactMethod\s+public\s+void\s+(\w+)\s*\(/g),m=>m[1]);
if(new Set(exportsList).size!==exportsList.length||!exportsList.includes('displayIncomingCall')||!exportsList.includes('startCall')) throw Error('Check RNCallKeep exports');
const changes=new Map();
if(original!==source)changes.set(java,source);
if(mode!=='--install'){
  if(pkg.scripts.postinstall && pkg.scripts.postinstall!==hook) throw Error('Existing postinstall. No changes.');
  if(fs.existsSync(script)&&read(script)!==read(__filename))throw Error('Existing script. No changes.');
  if(!fs.existsSync(script))changes.set(script,read(__filename));
  if(pkg.scripts.postinstall!==hook){
    pkg.scripts.postinstall=hook;
    changes.set('package.json',JSON.stringify(pkg,null,2)+'\n');
  }
}
console.log('CallKeep',version,'Pending',changes.size,...changes.keys());
if(mode!=='--check'&&changes.size){
  if(mode==='--apply'){
    const backup=fs.mkdtempSync(path.resolve('..','RamyaChat-before-callkeep-'));
    for(const f of changes.keys())if(fs.existsSync(f)){
      const to=path.join(backup,f);fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(f,to);
    }
    console.log('Backup',backup);
  }
  for(const [file,data] of changes){
    fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data);
  }
  console.log('Applied',changes.size);
}
