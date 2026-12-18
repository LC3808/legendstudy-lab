export type Fact = Record<string,string|number|boolean|undefined> & {
 sid:string;kind:string;date:string;at:string;score?:number;subject?:string;start?:number;end?:number;
};
export function parseFacts(data:unknown):Fact[]{
 if(!Array.isArray(data)||data.some(x=>!x||typeof x.sid!=='string'||typeof x.kind!=='string'||typeof x.date!=='string'||typeof x.at!=='string'))throw Error('Invalid report');
 return data;
}
export function groups(rows:Fact[],key:(r:Fact)=>string){
 const output=new Map<string,Fact[]>();
 for(const r of rows){const k=key(r);if(!output.has(k))output.set(k,[]);output.get(k)!.push(r)}
 return [...output];
}
export const users=(rows:Fact[])=>new Set(rows.map(x=>x.sid)).size;
export function duration(rows:Fact[]){
 let ms=0;
 for(const [,parts] of groups(rows.filter(r=>r.kind==='공부'),r=>r.sid)){
  let last=0;
  for(const part of parts.sort((a,b)=>a.start!-b.start!)){
   ms+=Math.max(0,part.end!-Math.max(last,part.start!));
   last=Math.max(last,part.end!);
  }
 }
 return ms;
}
export const elective=(r:Fact)=>String(r.variant??'').replace(/(?:^| *· *)(?:홀수형|짝수형|공통)$/,'').trim();
export const course=(r:Fact)=>[r.subject,elective(r)].filter(Boolean).join(' · ');
export function selectAttempts(rows:Fact[],mode:string){
 if(mode==='전체')return rows;
 return groups(rows,r=>JSON.stringify([r.sid,r.paper,elective(r),r.max])).map(([,a])=>a.reduce((x,y)=>{
  if(mode==='최고'&&x.score!==y.score)return (x.score??-1)>(y.score??-1)?x:y;
  return (Date.parse(x.at)>Date.parse(y.at))===(mode!=='최초')?x:y;
 }));
}
export function csv(rows:Fact[]){
 const cols=Array.from(new Set(rows.flatMap(x=>Object.keys(x)))).filter(k=>!['answers','at','account','accountId','user_id','name','email','display_name'].includes(k));
 const cell=(v:unknown)=>{const s=String(v??'');return '"'+(/^[\s]*[=+@-]/.test(s)?"'":"")+s.replaceAll('"','""')+'"'};
 return [cols.map(cell).join(','),...rows.map(x=>cols.map(k=>cell(x[k])).join(','))].join('\r\n');
}
