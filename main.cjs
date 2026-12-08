const {app,BrowserWindow,ipcMain,dialog,shell,Menu}=require('electron');
const path=require('node:path');
let session,win,busy=false;
function handle(name,fn){ipcMain.handle(name,async(event,...args)=>{
 if(event.sender!==win.webContents)throw Error('Untrusted sender');
 if(busy)throw Error('Another operation is running');
 busy=true;try{return await fn(...args);}finally{busy=false;}
});}
async function start(){
 const {Session,requireVersion}=await import('./core.mjs');session=new Session();
 win=new BrowserWindow({width:1200,height:820,minWidth:850,minHeight:600,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 win.webContents.on('will-prevent-unload',event=>require('./close-guard.cjs').confirmClose(event,dialog,win));
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
 const discovery=require('./discovery.cjs');
 const prefsPath=path.join(app.getPath('userData'),'save-location.json');
 let lastFolders={},detected=[],detectedVersion='FC 26';
 try{const p=JSON.parse(await require('node:fs/promises').readFile(prefsPath,'utf8'));for(const v of ['FC 26','FC 27']){const folder=p.lastFolders?.[v]??(v==='FC 26'?p.lastFolder:null);if(typeof folder==='string'&&path.isAbsolute(folder))lastFolders[v]=folder;}}catch{}
 async function openFile(file,version){const next=new Session(requireVersion(version));const tables=await next.open(file);session=next;lastFolders[version]=path.dirname(session.source);try{await require('node:fs/promises').mkdir(path.dirname(prefsPath),{recursive:true});await require('node:fs/promises').writeFile(prefsPath,JSON.stringify({lastFolders}));}catch{}return {file:session.source,tables,version,recovery:session.recovered?.report??null,compressedCareer:!!session.career};}
 handle('discover',async(version='FC 26')=>{detectedVersion=requireVersion(version);detected=await discovery.discover(discovery.candidateFolders({version,home:app.getPath('home'),documents:app.getPath('documents'),localAppData:process.env.LOCALAPPDATA,oneDrive:process.env.OneDrive,lastFolder:lastFolders[version]}));return detected;});
 handle('openDetected',async index=>{if(!Number.isInteger(index)||!detected[index])throw Error('Invalid detected save');return openFile(detected[index].file,detectedVersion);});
 handle('open',async(version='FC 26')=>{requireVersion(version);const p=await dialog.showOpenDialog(win,{title:'Open '+version+' save',properties:['openFile'],defaultPath:lastFolders[version]||path.join(process.env.LOCALAPPDATA||app.getPath('home'),'EA SPORTS '+version,'settings')});if(p.canceled)return null;return openFile(p.filePaths[0],version);});
 handle('bulk',async(...args)=>session.bulk(...args));
 handle('history',()=>session.history());
 handle('undo',()=>session.undo());
 handle('redo',()=>session.redo());
 handle('load',name=>session.load(name));
 handle('page',(...a)=>session.page(...a));
 handle('clubInfo',table=>session.clubInfo(table));
 handle('row',(...a)=>session.row(...a));
 handle('stage',(...a)=>session.stage(...a));
 handle('save',async()=>{
  const backupDir=path.join(app.getPath('userData'),'backups');
  let replace=false;
  if(session.career&&/^CmMgr[CL]\d{17}$/.test(path.basename(session.source))){
   const choice=await dialog.showMessageBox(win,{type:'question',title:'Save career changes',message:'Choose how to save your edited career',detail:'Close FC 27 first. A new copy keeps the original untouched. Replacing the opened save retains its exact filename and creates a verified original backup first. In-game acceptance is still experimental.',buttons:['Create new career copy','Replace opened save (backup first)','Cancel'],defaultId:0,cancelId:2,noLink:true});
   if(choice.response===2)return null;replace=choice.response===1;
  }
  if(replace){
   const r=await session.save(session.source,backupDir,{replaceOriginal:true});
   // Reopen the newly saved file so further changes are based on its verified data.
   try{r.reopened=await openFile(r.output,session.version);}
   catch(e){session=new Session(session.version);r.reopenError=String(e.message);}
   return r;
  }
  const p=await dialog.showSaveDialog(win,{title:'Save a NEW edited copy (keep the career filename without an extension)',defaultPath:require('./save-names.cjs').careerCopyPath(session.source)});
  if(p.canceled)return null;return session.save(p.filePath,backupDir);
 });
 handle('backups',async()=>{const p=path.join(app.getPath('userData'),'backups');await require('node:fs/promises').mkdir(p,{recursive:true});return shell.openPath(p);});
 const updater=require('./updater.cjs');
 const fs=require('node:fs/promises');
 const {constants}=require('node:fs');
 const requestUpdate=()=>{if(win&&!win.isDestroyed())win.webContents.send('update-request');};
 Menu.setApplicationMenu(Menu.buildFromTemplate([
 {label:'File',submenu:[{role:'quit'}]},
 {label:'About',submenu:[{label:'Update',click:requestUpdate},{label:'About FC Save Editor',click:()=>dialog.showMessageBox(win,{type:'info',title:'About',message:'FC Save Editor '+app.getVersion(),detail:'Unofficial offline career editor • Experimental preview',buttons:['OK']})}]}
 ]));
 handle('about',async()=>{const r=await dialog.showMessageBox(win,{type:'info',title:'About FC Save Editor',message:'FC Save Editor '+app.getVersion(),detail:'Unofficial offline career editor • Experimental preview',buttons:['Update','Close'],defaultId:0,cancelId:1});return r.response===0;});
 handle('updates',async()=>{
  const current=app.getVersion();
  const release=await updater.check(current);
  if(!release){await dialog.showMessageBox(win,{type:'info',title:'Update',message:'You are up to date',detail:'Installed version: '+current});return 'No newer published version available.';}
  const portable=!!process.env.PORTABLE_EXECUTABLE_FILE;
  const choice=await dialog.showMessageBox(win,{type:'question',title:'Update available',message:'Version '+release.version+' is available',detail:'Installed: '+current+'\nDownload the experimental '+(portable?'portable EXE':'Windows installer')+' and verify its SHA-256 checksum. These builds are not code-signed.',buttons:['Download update','Cancel'],defaultId:0,cancelId:1});
  if(choice.response!==0)return 'Update canceled.';
  const name=portable?'FC26SaveEditor-Portable.exe':'FC26SaveEditor-Setup.exe';
  let destination=null;
  if(portable){const p=await dialog.showSaveDialog(win,{title:'Save updated portable EXE under a new name',defaultPath:path.join(path.dirname(process.env.PORTABLE_EXECUTABLE_FILE),'FC26SaveEditor-'+release.version+'-Portable.exe')});if(p.canceled)return 'Update canceled.';destination=p.filePath;}
  const result=await updater.download(release,name,app.getPath('temp'),percent=>{if(win&&!win.isDestroyed())win.webContents.send('update-progress',percent);});
  if(portable){try{await fs.copyFile(result.file,destination,constants.COPYFILE_EXCL);}finally{await fs.rm(result.folder,{recursive:true,force:true});}await dialog.showMessageBox(win,{type:'info',title:'Update downloaded',message:'New portable version saved',detail:destination+'\nClose this version and launch the new file.'});return 'Portable update saved: '+destination;}
  const install=await dialog.showMessageBox(win,{type:'question',title:'Install update',message:'Download verified. Install version '+release.version+' now?',detail:'The editor will close. Your original saves and backups are retained.',buttons:['Install and close','Not now'],defaultId:0,cancelId:1});
  if(install.response!==0){await fs.rm(result.folder,{recursive:true,force:true});return 'Installation canceled.';}
  const error=await shell.openPath(result.file);if(error)throw Error('Installer could not start: '+error);
  setImmediate(()=>app.quit());return 'Installer started.';
 });
 await win.loadFile('index.html');
}
app.whenReady().then(start).catch(e=>{dialog.showErrorBox('Startup error',String(e));app.quit();});
app.on('window-all-closed',()=>app.quit());
