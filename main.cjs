const {app,BrowserWindow,ipcMain,dialog,shell}=require('electron');
const path=require('node:path');
let session,win,busy=false;
function handle(name,fn){ipcMain.handle(name,async(event,...args)=>{
 if(event.sender!==win.webContents)throw Error('Untrusted sender');
 if(busy)throw Error('Another operation is running');
 busy=true;try{return await fn(...args);}finally{busy=false;}
});}
async function start(){
 const {Session}=await import('./core.mjs');session=new Session();
 win=new BrowserWindow({width:1200,height:820,minWidth:850,minHeight:600,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
 handle('open',async()=>{const p=await dialog.showOpenDialog(win,{properties:['openFile']});if(p.canceled)return null;const next=new Session();const tables=await next.open(p.filePaths[0]);session=next;return {file:session.source,tables};});
 handle('load',name=>session.load(name));
 handle('page',(...a)=>session.page(...a));
 handle('row',(...a)=>session.row(...a));
 handle('stage',(...a)=>session.stage(...a));
 handle('save',async()=>{const p=await dialog.showSaveDialog(win,{title:'Save a NEW edited copy',defaultPath:session.source+'.edited'});if(p.canceled)return null;return session.save(p.filePath,path.join(app.getPath('userData'),'backups'));});
 handle('backups',async()=>{const p=path.join(app.getPath('userData'),'backups');await require('node:fs/promises').mkdir(p,{recursive:true});return shell.openPath(p);});
 handle('updates',()=>shell.openExternal('https://github.com/Brcak/EA-FC-26-Game-Save-Editor/releases'));
 await win.loadFile('index.html');
}
app.whenReady().then(start).catch(e=>{dialog.showErrorBox('Startup error',String(e));app.quit();});
app.on('window-all-closed',()=>app.quit());
