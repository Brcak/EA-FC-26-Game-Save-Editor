const {contextBridge,ipcRenderer}=require('electron');
const api={};for(const name of ['open','load','page','row','stage','save','backups','updates','about','discover','openDetected','bulk','history','undo','redo','clubInfo'])api[name]=(...args)=>ipcRenderer.invoke(name,...args);
api.onUpdateRequest=callback=>ipcRenderer.on('update-request',()=>callback());
api.onUpdateProgress=callback=>ipcRenderer.on('update-progress',(_event,percent)=>callback(percent));
contextBridge.exposeInMainWorld('editor',api);
