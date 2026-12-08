'use strict';
const $=id=>document.getElementById(id), api=window.editor;
let loaded=false,table=0,row=-1,offset=0,total=0,pending=0,dirty=false,working=false;
let selected=new Set(),pageIds=[],tableNames=[],found=[],undoable=false,redoable=false,clubInfo=null,club=null;
let activeVersion=null,activeFile=null,readOnly=false,exported=false,lastFocusScan=0;
const sameFile=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const unsaved=()=>dirty||(pending>0&&!exported);
const edition=()=>$('edition').value;
const setStatus=s=>$('status').textContent=s;
function controls(){for(const b of document.querySelectorAll('button'))b.disabled=working;$('edition').disabled=working;
 $('save').disabled=working||!loaded||(!pending&&!dirty);$('stage').disabled=working||row<0||readOnly;$('prev').disabled=working||offset===0;$('next').disabled=working||offset+100>=total;
 for(const id of ['load','search','tables','custom'])$(id).disabled=working||!loaded;
 for(const b of document.querySelectorAll('[data-table]'))b.disabled=working||!loaded;
 for(const b of $('presets').querySelectorAll('button'))b.disabled=working||row<0;
 $('openFound').disabled=working||!found.length;$('undo').disabled=working||!undoable;$('redo').disabled=working||!redoable;$('bulkApply').disabled=working||!selected.size;$('selectPage').disabled=working||!pageIds.length;$('clearSelection').disabled=working||!selected.size;
 $('finance').disabled=working||!loaded;
 $('clubFilter').disabled=working||!clubInfo?.clubs.length;$('myClub').disabled=working||clubInfo?.careerId==null;
 $('selectedCount').textContent=selected.size+' selected';$('bulkPanel').hidden=readOnly||tableNames[table]!=='players';
}
async function run(fn,showError=false){if(working)return;working=true;document.body.classList.add('busy');controls();try{await fn();}catch(e){const message='Error: '+e.message;setStatus(message);if(showError)alert(message);}finally{try{const h=await api.history();undoable=h.undo;redoable=h.redo;pending=h.pending;}catch{}working=false;document.body.classList.remove('busy');controls();}}
function abandon(){return !dirty||confirm('Discard unstaged field changes?');}
function resetRow(){row=-1;dirty=false;$('fields').textContent='Select a record.';$('presets').replaceChildren();$('presets').hidden=true;}
function setTables(t){club=null;clubInfo=null;$('clubPanel').hidden=true;tableNames=t.map(x=>x.name);selected.clear();pageIds=[];$('tables').replaceChildren();for(const x of t){const o=document.createElement('option');o.value=x.i;o.textContent=x.name+' • DB '+x.db+' • '+x.count+' rows';$('tables').append(o);}table=(t.find(x=>x.hasPlayers)||t.find(x=>x.count>0)||t[0])?.i??0;$('tables').value=String(table);offset=0;resetRow();}
const ratings=[70,75,80,85,90,95,99];
const attributeLabels={"acceleration":"Acceleration","sprintspeed":"Sprint speed","finishing":"Finishing","positioning":"Attacking positioning","shotpower":"Shot power","longshots":"Long shots","volleys":"Volleys","penalties":"Penalties","headingaccuracy":"Heading accuracy","vision":"Vision","crossing":"Crossing","freekickaccuracy":"Free-kick accuracy","shortpassing":"Short passing","longpassing":"Long passing","curve":"Curve","agility":"Agility","balance":"Balance","reactions":"Reactions","ballcontrol":"Ball control","dribbling":"Dribbling","composure":"Composure","interceptions":"Interceptions","defensiveawareness":"Defensive awareness","standingtackle":"Standing tackle","slidingtackle":"Sliding tackle","jumping":"Jumping","stamina":"Stamina","strength":"Strength","aggression":"Aggression","gkdiving":"GK diving","gkhandling":"GK handling","gkkicking":"GK kicking","gkpositioning":"GK positioning","gkreflexes":"GK reflexes"};
function displayValue(field,value){return field==='skillmoves'&&Number.isInteger(value)?String(value+1):String(value??'');}
function storedValue(field,value){if(field!=='skillmoves')return String(value);if(!/^[1-5]$/.test(String(value)))throw Error('Skill moves must be 1–5 stars');return String(Number(value)-1);}
const presetGroups=[['overallrating','Overall rating',ratings,false],['potential','Potential',ratings,false],['skillmoves','Skill moves',[1,2,3,4,5],true],['weakfootabilitytypecode','Weak foot',[1,2,3,4,5],true]];
function markPresets(){for(const b of $('presets').querySelectorAll('button')){const input=Array.from($('fields').querySelectorAll('input')).find(i=>i.dataset.field===b.dataset.field);b.setAttribute('aria-pressed',String(input?.dataset.initial===b.dataset.value));}}
function renderPresets(fields){
 const root=$('presets');root.replaceChildren();root.hidden=true;
 const finance=tableNames[table]==='career_managerpref';
 if(!finance&&(!Object.hasOwn(fields,'playerid')||!Object.hasOwn(fields,'overallrating')))return;
 if(!finance&&Object.keys(attributeLabels).every(k=>fields[k]?.editable)&&fields.overallrating?.editable&&fields.potential?.editable){
  const group=document.createElement('div');group.className='preset-group';const h=document.createElement('h3');h.textContent='Full player upgrade (all 34 attributes)';group.append(h);const help=document.createElement('small');help.textContent='Sets outfield and goalkeeper abilities to target, overall to target and raises potential if needed. Stars unchanged.';group.append(help);const line=document.createElement('div');line.className='preset-line';for(const n of ratings){const b=document.createElement('button');b.textContent=n;b.title='Set all attributes to '+n;b.onclick=()=>{if(!abandon()||!confirm('Set all 34 abilities including goalkeeping to '+n+'? Higher abilities will also be lowered.'))return;run(async()=>{pending=await api.bulk(table,[row],'fullupgrade',String(n));exported=false;const updated=await api.row(table,row);for(const i of $('fields').querySelectorAll('input')){i.value=displayValue(i.dataset.field,updated[i.dataset.field]?.value);i.dataset.initial=i.value;}dirty=false;markPresets();await refresh();setStatus('Full player upgrade staged • '+pending+' changed fields');},true);};line.append(b);}group.append(line);root.append(group);
 }
 const groups=finance?['transferbudget','wagebudget'].map(field=>[field,field==='transferbudget'?'Transfer budget':'Wage budget',field==='transferbudget'?[10000000,50000000,100000000,250000000,500000000,1000000000]:[100000,500000,1000000,5000000],false]):presetGroups;
 for(const [field,label,values,stars] of groups){
  if(!fields[field]?.editable||typeof fields[field].value!=='number')continue;
  const group=document.createElement('div');group.className='preset-group';
  const heading=document.createElement('h3');heading.textContent=label;group.append(heading);
  const line=document.createElement('div');line.className='preset-line';
  for(const n of values){
   const b=document.createElement('button');b.dataset.field=field;b.dataset.value=String(n);
   b.textContent=stars?'★'.repeat(n):finance?n.toLocaleString():String(n);b.title=label+' '+n;b.setAttribute('aria-label',label+' '+n+(stars?' stars':''));
   b.onclick=()=>run(async()=>{
    const input=Array.from($('fields').querySelectorAll('input')).find(i=>i.dataset.field===field);
    if(!input||input.disabled||row<0)throw Error('Select an editable player');
    pending=await api.stage(table,row,{[field]:storedValue(field,n)});exported=false;
    input.value=String(n);input.dataset.initial=input.value;
    dirty=Array.from($('fields').querySelectorAll('input:not(:disabled)')).some(i=>i.value!==i.dataset.initial);
    markPresets();await refresh();setStatus(label+' set to '+n+' • '+pending+' staged fields • Save edited copy to export');
   });line.append(b);
  }group.append(line);root.append(group);
 }
 root.hidden=!root.childElementCount;markPresets();
}
async function configureClub(){club=null;clubInfo=null;$('clubPanel').hidden=tableNames[table]!=='players';$('listTitle').textContent=tableNames[table]==='players'?'Players':'Records';if($('clubPanel').hidden)return;
 clubInfo=await api.clubInfo(table);const sel=$('clubFilter');sel.replaceChildren();const all=document.createElement('option');all.value='';all.textContent='All players';sel.append(all);
 for(const c of clubInfo.clubs){const o=document.createElement('option');o.value=c.id;o.textContent=c.name+' ('+c.count+')';sel.append(o);}
 const current=clubInfo.clubs.find(c=>c.id===clubInfo.careerId);club=current?.id??null;sel.value=club===null?'':String(club);
 $('careerClub').textContent=current?'My Club: '+current.name:'Career club not identified';$('clubHint').textContent=clubInfo.warning||(current?'Showing your career squad by default.':'Choose a club from the list. Names unavailable in the database appear as IDs.');
}
$('clubFilter').onchange=()=>{if(!abandon()){$('clubFilter').value=club??'';return;}run(async()=>{club=$('clubFilter').value===''?null:Number($('clubFilter').value);selected.clear();offset=0;resetRow();await refresh();});};
$('myClub').onclick=()=>{if(!abandon()||clubInfo?.careerId==null)return;run(async()=>{club=clubInfo.careerId;$('clubFilter').value=String(club);selected.clear();offset=0;resetRow();$('search').value='';await refresh();});};
async function refresh(){if(!$('tables').options.length){$('rows').textContent='Table not present in this save.';total=0;pageIds=[];$('count').textContent='0 records';return;}
 const data=await api.page(table,$('search').value,offset,club);total=data.total;pageIds=data.rows.map(r=>r.i);$('count').textContent=total? (offset+1)+'–'+Math.min(total,offset+100)+' / '+total:'0 records';$('rows').replaceChildren();
 for(const r of data.rows){const b=document.createElement('button');b.className='record'+(r.i===row?' active':'');b.textContent=r.summary;b.onclick=()=>{if(!abandon())return;run(async()=>{const fields=await api.row(table,r.i);resetRow();row=r.i;dirty=false;$('fields').replaceChildren();for(const [key,info] of Object.entries(fields)){const l=document.createElement('label');l.className='field';const s=document.createElement('span');s.textContent=key==='skillmoves'?'Skill moves (stars)':attributeLabels[key]||key;const i=document.createElement('input');i.value=displayValue(key,info.value);i.dataset.field=key;i.dataset.initial=i.value;i.disabled=!info.editable;i.oninput=()=>{dirty=Array.from($('fields').querySelectorAll('input:not(:disabled)')).some(f=>f.value!==f.dataset.initial);controls();};l.append(s,i);$('fields').append(l);}renderPresets(fields);setStatus('Editing '+(r.name||'row '+row));});};if(!readOnly&&tableNames[table]==='players'){const wrap=document.createElement('div');wrap.className='record-line';const check=document.createElement('input');check.type='checkbox';check.setAttribute('aria-label','Select player row '+r.i);check.checked=selected.has(r.i);check.onchange=()=>{if(check.checked){if(selected.size>=1000){check.checked=false;setStatus('Select up to 1000 players');return;}selected.add(r.i);}else selected.delete(r.i);controls();};wrap.append(check,b);$('rows').append(wrap);}else $('rows').append(b);}
}
function canOpen(){return abandon()&&(!pending||exported||confirm('Discard staged changes and open another save?'));}
async function opened(r){if(!r)return;loaded=true;pending=0;exported=false;$('saveFinder').hidden=true;activeVersion=r.version;activeFile=r.file;readOnly=!!r.recovery;$('info').textContent=r.version+' • '+r.file+(readOnly?' • READ ONLY — recovered embedded databases; original untouched':r.compressedCareer?' • Zstandard career decoded — player presets enabled; experimental export':'');setTables(r.tables);$('search').value='';await configureClub();await refresh();setStatus(readOnly?'Recovered '+r.recovery.decoded+' databases, '+total+' visible records. Read only. Some tables may be unsupported. Scan: '+JSON.stringify(r.recovery):'Save opened. '+total+' visible records. '+(total?'Select a player to edit.':'Select All players or another database.'));}
$('open').onclick=()=>{if(canOpen())run(async()=>opened(await api.open(edition())),true);};
$('openFound').onclick=()=>{if(canOpen())run(async()=>opened(await api.openDetected(Number($('foundSaves').value))),true);};
$('closeFinder').onclick=()=>$('saveFinder').hidden=true;
function renderFinder(previous=null){
 const sel=$('foundSaves');sel.replaceChildren();
 const latest=found.findIndex(s=>s.career);
 for(const [i,s] of found.entries()){const o=document.createElement('option');o.value=i;o.textContent=(i===latest?'Newest timestamped career • ':'')+(sameFile(s.file,activeFile)?'Opened • ':'')+s.name+' • '+new Date(s.career?.timestamp??s.modified).toLocaleString()+' • '+s.file;sel.append(o);}
 const match=found.findIndex(s=>sameFile(s.file,previous));
 if(match>=0)sel.value=String(match);else if(latest>=0)sel.value=String(latest);
 $('finderInfo').textContent=found.length+' possible saves. Timestamped careers are sorted by the filename date; backups are excluded. Select the intended career before opening.';
}
async function findSaves(initial=false,quiet=false){await run(async()=>{
 const previous=found[Number($('foundSaves').value)]?.file;
 if(!quiet)setStatus('Scanning common '+edition()+' save folders…');
 found=await api.discover(edition());renderFinder(quiet?previous:null);
 if(quiet){
  const current=found.find(s=>sameFile(s.file,activeFile));const newer=current?.career&&found.find(s=>s.career?.prefix===current.career.prefix&&s.career.timestamp>current.career.timestamp);
  if(newer){$('saveFinder').hidden=false;$('foundSaves').value=String(found.indexOf(newer));$('finderInfo').textContent='A newer timestamped save was found. It may be a different career. Your opened file and edits have not changed; verify the selected save before opening.';}
  else if(activeFile&&!current){$('saveFinder').hidden=!found.length;$('finderInfo').textContent='The opened filename is no longer in the detected list. Find and verify the latest save before editing.';}
  return;
 }
 $('saveFinder').hidden=!found.length;
 if(found.length)setStatus('Found '+found.length+' possible saves. Verify the latest career, then click Open selected save.');
 else{setStatus('No saves detected. Browse to a local save manually.');if(initial||canOpen())await opened(await api.open(edition()));}
 });}
$('detect').onclick=()=>findSaves();
$('edition').onchange=()=>{found=[];$('foundSaves').replaceChildren();$('saveFinder').hidden=true;controls();findSaves();};
window.addEventListener('focus',()=>{const now=Date.now();if(working||!loaded||activeVersion!==edition()||now-lastFocusScan<3000)return;lastFocusScan=now;findSaves(false,true);});
function bulkValues(){const star=['skillmoves','weakfootabilitytypecode'].includes($('bulkField').value);$('bulkValue').replaceChildren();for(const n of star?[1,2,3,4,5]:ratings){const o=document.createElement('option');o.value=n;o.textContent=star?'★'.repeat(n):String(n);$('bulkValue').append(o);}}
for(const [key,label] of Object.entries(attributeLabels)){const o=document.createElement('option');o.value=key;o.textContent=label;$('bulkField').append(o);}
$('bulkField').onchange=bulkValues;bulkValues();
$('selectPage').onclick=()=>run(async()=>{for(const i of pageIds){if(selected.size>=1000)break;selected.add(i);}await refresh();});
$('clearSelection').onclick=()=>run(async()=>{selected.clear();await refresh();});
$('bulkApply').onclick=()=>{if(!abandon()||!selected.size)return;if(!confirm('Stage '+$('bulkField').selectedOptions[0].textContent+' = '+$('bulkValue').value+' for '+selected.size+' selected players?'+($('bulkField').value==='fullupgrade'?' All 34 outfield and goalkeeper abilities will be set to this value, including lowering higher stats; potential is raised if needed.':'')))return;run(async()=>{pending=await api.bulk(table,[...selected],$('bulkField').value,storedValue($('bulkField').value,$('bulkValue').value));exported=false;resetRow();await refresh();setStatus('Bulk edit staged for '+selected.size+' players • '+pending+' changed fields');});};
for(const action of ['undo','redo'])$(action).onclick=()=>{if(!abandon())return;run(async()=>{const h=await api[action]();pending=h.pending;exported=false;resetRow();await refresh();setStatus(action+' • '+pending+' staged fields');});};
async function load(name){if(!loaded||!abandon())return;await run(async()=>{setTables(await api.load(name));$('search').value='';await configureClub();await refresh();setStatus('Loaded '+name+' • '+pending+' staged fields');});}
for(const b of document.querySelectorAll('[data-table]'))b.onclick=()=>load(b.dataset.table);
$('finance').onclick=()=>{if(!loaded||!abandon())return;if(activeVersion==='FC 27'){alert('FC 27 club budget is not yet mapped. The club worth field is not a transfer budget. No budget changes will be attempted.');setStatus('FC 27 budget mapping not verified.');return;}run(async()=>{const t=await api.load('career_managerpref');setTables(t);$('search').value='';await configureClub();await refresh();setStatus(total?'Select your manager finance record to edit transfer and wage budgets.':'No mapped career_managerpref finance records in this save.');},true);};
$('load').onclick=()=>load($('custom').value.trim());
$('tables').onchange=()=>{if(!abandon()){$('tables').value=table;return;}run(async()=>{table=Number($('tables').value);selected.clear();offset=0;resetRow();await configureClub();await refresh();});};
$('search').onkeydown=e=>{if(e.key==='Enter')run(async()=>{offset=0;await refresh();});};
$('prev').onclick=()=>run(async()=>{offset=Math.max(0,offset-100);await refresh();});
$('next').onclick=()=>run(async()=>{offset+=100;await refresh();});
$('stage').onclick=()=>run(async()=>{const values={};for(const i of $('fields').querySelectorAll('input:not(:disabled)'))if(i.value!==i.dataset.initial)values[i.dataset.field]=storedValue(i.dataset.field,i.value);pending=await api.stage(table,row,values);if(Object.keys(values).length)exported=false;for(const i of $('fields').querySelectorAll('input'))i.dataset.initial=i.value;dirty=false;markPresets();await refresh();setStatus(pending+' staged fields • Save edited copy to apply');});
$('save').onclick=()=>{if(!loaded)return;run(async()=>{
 if(dirty){const values={};for(const i of $('fields').querySelectorAll('input:not(:disabled)'))if(i.value!==i.dataset.initial)values[i.dataset.field]=storedValue(i.dataset.field,i.value);pending=await api.stage(table,row,values);if(Object.keys(values).length)exported=false;for(const i of $('fields').querySelectorAll('input'))i.dataset.initial=i.value;dirty=false;markPresets();await refresh();}
 if(!pending){setStatus('No changed fields to save.');return;}
 if(!confirm('Save experimental '+activeVersion+' edits? Close the game first. In-game compatibility is not guaranteed.'))return;
 const r=await api.save();if(!r)return;
 if(r.reopened)await opened(r.reopened);
 if(r.reopenError){loaded=false;pending=0;setTables([]);$('rows').replaceChildren();$('info').textContent='Saved career; reopen it manually.';}
 exported=true;
 const message='Verified '+r.changes+' edited fields. '+(r.replaced?'Opened career replaced with a verified backup.':'New career copy created. Load the new save in-game, not the original.')+'\nSaved: '+r.output+'\nBackup: '+r.backup+(r.reopenError?'\nReopen manually: '+r.reopenError:'');
 setStatus(message);alert(message);
 },true);};
$('backups').onclick=()=>run(()=>api.backups());
function update(){if(unsaved()){setStatus('Export any unsaved edits before updating.');return;}run(async()=>{setStatus('Checking for updates…');setStatus(await api.updates());});}
$('updates').onclick=update;
$('about').onclick=async()=>{if(working)return;let yes=false;await run(async()=>{yes=await api.about();});if(yes)update();};
api.onUpdateRequest(update);
api.onUpdateProgress(percent=>setStatus('Downloading update: '+percent+'%'));

window.onbeforeunload=e=>{if(unsaved()){e.preventDefault();e.returnValue=false;return false;}};controls();findSaves(true);
