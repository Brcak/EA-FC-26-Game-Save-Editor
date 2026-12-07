const {contextBridge,ipcRenderer}=require('electron');
const api={};for(const name of ['open','load','page','row','stage','save','backups','updates'])api[name]=(...args)=>ipcRenderer.invoke(name,...args);
contextBridge.exposeInMainWorld('editor',api);
