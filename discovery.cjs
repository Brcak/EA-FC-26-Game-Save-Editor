'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
function candidateFolders({home,documents,localAppData,oneDrive,lastFolder,version='FC 26'}){
 if(!['FC 26','FC 27'].includes(version))throw Error('Unsupported game version');
 const game='EA SPORTS '+version;
 const roots=[localAppData&&path.join(localAppData,game,'settings'),home&&path.join(home,'AppData','Local',game,'settings'),documents&&path.join(documents,game,'settings'),documents&&path.join(documents,version,'settings'),oneDrive&&path.join(oneDrive,'Documents',game,'settings'),oneDrive&&path.join(oneDrive,'Documents',version,'settings'),lastFolder].filter(Boolean);
 return [...new Set(roots.map(x=>path.resolve(x)))];
}
function saveName(name){return /^(Career|CmMgr|CmPlr|CmPlayer|Squads)/i.test(name)&&!/(?:\.(?:backup|bak|edited|tmp|json|log|ini|exe|zip|txt|xml)(?:\.|$)|~$)/i.test(name);}
function careerStamp(name){const m=/^(CmMgr[A-Z]?|CmPlr[A-Z]?|CmPlayer[A-Z]?|Career)(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{3})$/i.exec(name);if(!m)return null;const [y,mo,d,h,mi,s,ms]=m.slice(2).map(Number);const date=new Date(y,mo-1,d,h,mi,s,ms);if(date.getFullYear()!==y||date.getMonth()!==mo-1||date.getDate()!==d||date.getHours()!==h||date.getMinutes()!==mi||date.getSeconds()!==s)return null;return {prefix:m[1].toLowerCase(),timestamp:date.getTime()};}
async function discover(roots){
 const seen=new Set(),files=[];
 for(const root of roots){
  let entries;try{entries=await fs.readdir(root,{withFileTypes:true});}catch{continue;}
  for(const e of entries){
   if(!e.isFile()||!saveName(e.name))continue;
   try{const file=await fs.realpath(path.join(root,e.name));const key=process.platform==='win32'?file.toLowerCase():file;if(seen.has(key))continue;const s=await fs.stat(file);if(!s.isFile()||s.size<16||s.size>512*1024*1024)continue;seen.add(key);files.push({file,name:e.name,modified:s.mtimeMs,size:s.size,career:careerStamp(e.name)});}catch{}
  }
 }
 return files.sort((a,b)=>(b.career?.timestamp??b.modified)-(a.career?.timestamp??a.modified)||b.modified-a.modified||a.name.localeCompare(b.name)).slice(0,200);
}
module.exports={candidateFolders,saveName,careerStamp,discover};
