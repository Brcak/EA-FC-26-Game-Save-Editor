// Read-only presentation indexes. Never use template roster memberships.
export const ROSTER_TABLES=['players','teams','teamplayerlinks','career_users','cm_teamsheets','cm_mentalities','playernames','dcplayernames','editedplayernames'];
const records=(db,name)=>db?.tables?.find(t=>t.name===name)?.records||[];
const validId=n=>Number.isSafeInteger(n)&&n>0;
const clean=x=>typeof x==='string'?x.trim():'';
function addNames(map,db){
 for(const table of ['playernames','dcplayernames'])for(const r of records(db,table)){
  const id=r.nameid??r.playernameid??r.id;const name=clean(r.name)||clean(r.playername);
  if(validId(id)&&name)map.set(id,name);
 }
}
function teamLabel(t){return clean(t.teamname)||clean(t.teamabbreviation);}
function addTeams(map,db){for(const t of records(db,'teams'))if(validId(t.teamid)&&teamLabel(t))map.set(t.teamid,teamLabel(t));}
export function buildRoster(data,template){
 const baseNames=new Map(),baseTeams=new Map();
 for(const db of template?.databases||[]){addNames(baseNames,db);addTeams(baseTeams,db);}
 const careerIds=new Set();
 for(const db of data.databases)for(const u of records(db,'career_users'))if(validId(u.clubteamid))careerIds.add(u.clubteamid);
 let careerId=careerIds.size===1?[...careerIds][0]:null;
 if(careerIds.size===0){const sheetIds=new Set(),mentalityIds=new Set();for(const db of data.databases){for(const r of records(db,'cm_teamsheets'))if(validId(r.teamid))sheetIds.add(r.teamid);for(const r of records(db,'cm_mentalities'))if(validId(r.teamid))mentalityIds.add(r.teamid);}if(sheetIds.size===1&&mentalityIds.size===1&&[...sheetIds][0]===[...mentalityIds][0])careerId=[...sheetIds][0];}
 const indexes=new Map();
 for(const [di,db] of data.databases.entries()){
  const players=records(db,'players');if(!players.length)continue;
  const names=new Map(baseNames),teams=new Map(baseTeams);
  addNames(names,db);addTeams(teams,db);
  const edited=new Map(records(db,'editedplayernames').filter(r=>validId(r.playerid)).map(r=>[r.playerid,r]));
  const links=new Map(),counts=new Map(),playerIds=new Set(players.map(p=>p.playerid));
  for(const l of records(db,'teamplayerlinks')){
   if(!validId(l.teamid)||!validId(l.playerid)||!playerIds.has(l.playerid))continue;
   let set=links.get(l.playerid);if(!set)links.set(l.playerid,set=new Set());if(set.has(l.teamid))continue;set.add(l.teamid);counts.set(l.teamid,(counts.get(l.teamid)||0)+1);
  }
  const byId=new Map();
  for(const p of players){
   if(!validId(p.playerid))continue;
   const e=edited.get(p.playerid)||{};
   const first=clean(e.firstname)||clean(p.firstname)||names.get(p.firstnameid)||'';
   const last=clean(e.surname)||clean(e.lastname)||clean(p.surname)||clean(p.lastname)||names.get(p.lastnameid)||'';
   const common=clean(e.commonname)||clean(p.commonname)||names.get(p.commonnameid)||'';
   const name=common||[first,last].filter(Boolean).join(' ')||'Player #'+p.playerid;
   byId.set(p.playerid,{name,search:[first,last,common,name].join(' '),teams:[...(links.get(p.playerid)||[])].map(id=>({id,name:teams.get(id)||'Club #'+id}))});
  }
  const clubs=[...counts].map(([id,count])=>({id,name:teams.get(id)||'Club #'+id,count})).sort((a,b)=>a.name.localeCompare(b.name));
  indexes.set(di,{byId,clubs,careerId:clubs.some(c=>c.id===careerId)?careerId:null});
 }
 return {indexes,careerId};
}
