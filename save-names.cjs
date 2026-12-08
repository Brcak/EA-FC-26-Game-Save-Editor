'use strict';
const path=require('node:path');
function careerCopyPath(source,date=new Date()){
 const original=path.basename(source);
 const match=/^(CmMgr[CL]|CmPlr[A-Z]?|Career)\d{17}$/i.exec(original);
 if(!match)return source+'.edited';
 const pad=(n,len=2)=>String(n).padStart(len,'0');
 const timestamp=pad(date.getFullYear(),4)+pad(date.getMonth()+1)+pad(date.getDate())+pad(date.getHours())+pad(date.getMinutes())+pad(date.getSeconds())+pad(date.getMilliseconds(),3);
 return path.join(path.dirname(source),match[1]+timestamp);
}
module.exports={careerCopyPath};
