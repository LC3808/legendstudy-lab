'use client';
import './admin-analytics.css';
import {useEffect,useState,useMemo} from 'react';
import {useAuth} from '@/components/auth-context';
import {gaDates,gaErrorMessage,type GaTable} from '@/lib/admin/ga4-report';
import {featureNames,type AppPlatform,type AppUsageReport as Report} from '@/lib/admin/app-usage-report';
type Pair=[number,number];
type Growth={
 days:number; through:string; members:number; new:number; previous:number;
 active:[number,number,number]; learning:Pair; retention:Record<string,Pair>;
 actions:Record<string,Pair>|null;
};
type School={office_code:string;school_code:string;active_users:number};
function rate([n,total]:Pair){
 return total>0 ? ((n/total)*100).toFixed(2)+'% ('+n+'/'+total+')' : '관측 완료 대상 없음';
}
function MemberGrowth({days,range}:{days:number;range:{p_from:string;p_to:string}}){
 const {client,user}=useAuth();
 const [growth,setGrowth]=useState<Growth|null>();
 const [schools,setSchools]=useState<School[]|null>();
 useEffect(()=>{
  if(!client||!user)return;
  let alive=true;
  void (async()=>{
   try{
    const {data,error}=await client.rpc('admin_app_growth',{p_days:days});
    if(error||data?.days!==days||!Array.isArray(data.active)||!data.retention||!data.learning)throw Error();
    if(alive)setGrowth(data);
   }catch{if(alive)setGrowth(null);}
  })();
  void (async()=>{
   try{
    const {data,error}=await client.rpc('admin_study_by_school',{...range,p_grade:null,p_min_users:5});
    if(error||!Array.isArray(data?.schools))throw Error();
    if(alive)setSchools((data.schools as School[]).filter(s=>s.active_users>=5).sort((a,b)=>b.active_users-a.active_users).slice(0,10));
   }catch{if(alive)setSchools(null);}
  })();
  return ()=>{alive=false;};
 },[client,user,days,range]);
 const labels:Record<string,string>={study:'학습 완료',mock:'모의고사 채점',review:'복습 완료',essay:'첨삭 완료'};
 return <section>
  <h2>회원 성장 · 전체 기기</h2>
  {growth===undefined?<p>회원 집계 중…</p>:!growth?<p>회원 집계 미연결 · GA4와 별도입니다.</p>:<>
   <p>현재 보유 회원 기준 · {growth.through}까지 최근 {days}일 · 탈퇴자 소급 제외</p>
   <div className="focus-kpis">
    {Object.entries({'신규 가입':growth.new,'직전 동기간 가입':growth.previous,'누적 보유 회원':growth.members,
     '서버 활동 1일':growth.active[0],'서버 활동 7일':growth.active[1],'서버 활동 30일':growth.active[2],
     '서버 활동 1일 / 30일':growth.active[2]?rate([growth.active[0],growth.active[2]]):'산출 불가',
     '가입 후 7일 내 첫 학습':rate(growth.learning),
     ...Object.fromEntries(Object.entries(growth.retention).map(([day,pair])=>['D'+day+' 학습 재방문',rate(pair)]))
    }).map(([label,value])=><div key={label} className="focus-kpi"><p className="focus-kpi__l">{label}</p><strong>{value}</strong></div>)}
   </div>
   <p className="focus-note">학습·채점·첨삭·복습이 기록된 회원만 기기 간 중복을 제거합니다. 재방문은 기간 내 가입자 중 해당 날짜가 끝난 회원의 정확히 해당 일자 활동입니다. 첫 학습은 복습을 제외합니다. 오늘은 집계 중입니다.</p>
   <Ranking title="서버 기록 · 학습 완료와 복습" table={{columns:['eventCount','totalUsers'],totalRows:Object.keys(growth.actions??{}).length,limited:false,
    rows:Object.entries(growth.actions??{}).map(([k,values])=>({label:labels[k],values})).sort((a,b)=>b.values[0]-a.values[0])}}/>
  </>}
  <details><summary>학교별 공부 기록자 · 5명 이상</summary>
   <p>현재 프로필 소속 · 활동 당시 소속과 다를 수 있습니다.</p>
   {schools?.length?schools.map(s=><p key={s.office_code+'-'+s.school_code}>{s.office_code} · {s.school_code} <meter max={schools[0].active_users} value={s.active_users}/> {s.active_users}명</p>):<p>{schools===undefined?'조회 중…':schools===null?'학교 집계 미연결':'표시 가능한 학교 없음'}</p>}
  </details>
 </section>;
}
function Stickiness({active}:{active:Extract<Report,{state:'CONNECTED'}>['active']}){
 const day=active.find(x=>x.days===1)?.users,month=active.find(x=>x.days===30)?.users;
 return <p><strong>GA4 DAU/MAU</strong> {day!=null&&month?rate([day,month]):'산출 불가'}</p>;
}

function Ranking({title,table,countLabel='실행 수'}:{title:string;table:GaTable|null;countLabel?:string}){
 return <section><h3>{title}</h3>{!table?<p>미연결 · 이벤트 보고서 차원 등록이 필요합니다.</p>:!table.rows.length?<p>수집 대기 · 선택 기간의 이벤트 수신이 아직 확인되지 않았습니다.</p>:<div className="analytics-table"><table><thead><tr><th scope="col">순위</th><th scope="col">대상</th>{table.columns.map(c=><th scope="col" key={c}>{c==='totalUsers'?'고유 이용자':countLabel}</th>)}</tr></thead><tbody>{table.rows.map((r,i)=><tr key={i}><td>{i+1}</td><th scope="row">{r.label}</th>{r.values.map((n,j)=><td key={j}>{j===0&&<meter aria-hidden="true" style={{width:'4rem',marginRight:8}} max={Math.max(1,...table.rows.map(row=>row.values[0]))} value={n}/>}{n.toLocaleString('ko-KR')}</td>)}</tr>)}</tbody></table></div>}</section>;
}
function PreviousPeriod({report,platform}:{report:Extract<Report,{state:'CONNECTED'}>;platform:AppPlatform}){
 const {client,user}=useAuth();
 const [previous,setPrevious]=useState<GaTable|null>();
 const [loading,setLoading]=useState(false);
 const end=Date.parse(report.from)-86400000;
 const to=new Date(end).toISOString().slice(0,10);
 const from=new Date(end-(Date.parse(report.to)-Date.parse(report.from))).toISOString().slice(0,10);
 async function compare(){
  if(!client||!user||loading)return;
  setLoading(true);
  try{
   const token=(await client.auth.getSession()).data.session?.access_token;
   if(!token)throw Error();
   const res=await fetch(`/api/admin/ga4?from=${from}&to=${to}&surface=app&platform=${platform}`,{headers:{Authorization:'Bearer '+token},cache:'no-store'});
   const body:Report=await res.json();
   if(!res.ok||body.state!=='CONNECTED'||body.from!==from||body.to!==to||!body.events||body.timeZone!==report.timeZone||body.propertyId!==report.propertyId)throw Error();
   setPrevious(body.events);
  }catch{setPrevious(null);}finally{setLoading(false);}
 }
 const labels={screen_view:'화면 조회',menu_view:'메뉴 진입',menu_click:'메뉴 클릭',...featureNames};
 const pair=(values?:number[])=>values?values.join(' / '):'수신 미확인';
 const rows=Object.entries(labels).map(([name,label])=>({label,now:report.events?.rows.find(e=>e.label===name),before:previous?.rows.find(e=>e.label===name)})).filter(row=>row.now||row.before);
 return <section>
  <h3>직전 동기간 · {from} ~ {to}</h3>
  {!previous?<><button type="button" disabled={loading} onClick={compare}>{loading?'비교 중…':'이전 기간과 비교'}</button>
   {previous===null&&<p>비교 기간을 불러오지 못했어요.</p>}</>:
   <div className="analytics-table"><table><thead><tr><th>행동</th><th>직전 횟수 / 고유 이용자</th><th>현재 횟수 / 고유 이용자</th></tr></thead>
    <tbody>{rows.map(({label,now,before})=><tr key={label}><th scope="row">{label}</th><td>{pair(before?.values)}</td><td>{pair(now?.values)}</td></tr>)}</tbody></table>
    {!previous.rows.length&&<p>직전 기간 수신 미확인</p>}</div>}
 </section>;
}
export function AppUsageReport({window,refresh}:{window:{p_from:string;p_to:string};refresh:string}){
 const [platform,setPlatform]=useState<AppPlatform>('all');
 const {client,user}=useAuth();const {from,to}=gaDates(window);const key=JSON.stringify([user?.id,from,to,refresh,platform]);
 const [result,setResult]=useState<{key:string;report?:Report;error?:string}>();
 useEffect(()=>{let alive=true;const controller=new AbortController();
 void(async()=>{try{
  if(!client||!user)throw new Error('LOGIN_REQUIRED');
  const {data}=await client.auth.getSession();const token=data.session?.access_token;if(!token)throw new Error('LOGIN_REQUIRED');
  const response=await fetch(`/api/admin/ga4?from=${from}&to=${to}&surface=app&platform=${platform}`,{headers:{Authorization:`Bearer ${token}`},signal:controller.signal,cache:'no-store'});
  const body=await response.json();if(!response.ok)throw new Error(body?.code??'READ_UNAVAILABLE');
  if(body?.version!=='ga4-app-usage-v1'||!['CONNECTED','UNCONNECTED'].includes(body.state))throw new Error('INVALID_RESPONSE');
  if(body.state==='CONNECTED'&&(!Array.isArray(body.active)||!Array.isArray(body.missingDimensions)))throw new Error('INVALID_RESPONSE');
  if(alive)setResult({key,report:body});
 }catch(e){if(alive)setResult({key,error:gaErrorMessage(e instanceof Error?e.message:null)});}})();
 return()=>{alive=false;controller.abort();};},[client,user,from,to,key,platform]);
 const current=result?.key===key?result:null,r=current?.report;
 return <div className="app-usage-report"><label>플랫폼 <select value={platform} onChange={e=>setPlatform(e.target.value as AppPlatform)}><option value="all">iOS + Android</option><option value="ios">iOS</option><option value="android">Android</option></select></label>
 {!current?<p role="status">앱 이용 분석 조회 중…</p>:current.error?<p role="alert">{current.error}</p>:r?.state==='UNCONNECTED'?<p role="status"><strong>미연결 · 앱 Analytics 스트림 연결이 필요합니다.</strong> 앱 활성 이용자·메뉴 TOP 10·자료 TOP 20은 수집 연결 후 표시됩니다.</p>:r?.state==='CONNECTED'?<>
 <p className="focus-note">앱 GA4 · {r.from} ~ {r.to} · {r.timeZone} · 조회 {new Date(r.fetchedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} KST</p>
 {r.timeZone!=='Asia/Seoul'&&<p role="status">GA4 속성 시간대가 KST와 다릅니다. 기간 수치는 표시된 속성 시간대를 기준으로 합니다.</p>}
 <p className="focus-note">{r.observationFrom??'수집 기록 조회 범위 미확인'} 이후 보고서에서 확인한 최초 수신일: {r.firstObserved??'확인 불가'} · 최근 수신일: {r.lastObserved??'확인 불가'}. 실제 설치·수집 시작일과 다를 수 있습니다. 신규 기능 이벤트는 업데이트된 앱 이후에만 수집됩니다.</p>
 <div className="focus-kpis">{[
 ['이벤트 발생 수',r.summary?.rows[0]?.values[0]],['화면 조회 수',r.events?.rows.find(e=>e.label==='screen_view')?.values[0]],['메뉴 클릭 수',r.events?.rows.find(e=>e.label==='menu_click')?.values[0]],['기능 실행 수',r.events?.rows.some(e=>e.label in featureNames)?r.events.rows.filter(e=>e.label in featureNames).reduce((n,e)=>n+e.values[0],0):undefined],['고유 이용자 수',r.summary?.rows[0]?.values[1]],
 ].map(([label,value])=><div className="focus-kpi" key={label}><p className="focus-kpi__l">{label}</p><p className="focus-kpi__v">{typeof value==='number'?value.toLocaleString():'수신 미확인'}</p></div>)}</div>
 <p className="focus-note">선택 기간 · 등록된 행동 이벤트 범위. 이벤트가 없는 항목은 미수집·반영 지연과 0회 이용을 구분할 수 없어 수신 미확인으로 표시합니다. 메뉴 클릭은 하단 5개 탐색 메뉴의 실제 선택이며 화면 이동과 별도입니다. 화면 TOP 10은 등록된 화면명만 포함하므로 자동·미등록 화면을 포함한 전체 화면 조회 수와 범위가 다릅니다.</p>
 <Ranking title="인기 화면 TOP 10" table={r.screens??null} countLabel="화면 조회"/>
 <Ranking title="인기 메뉴 TOP 10 · 클릭" table={r.menuClicks??null} countLabel="클릭 수"/>
 <Ranking title="기능별 이용 · 높은 순" table={r.events?{...r.events,rows:r.events.rows.filter(e=>e.label in featureNames).sort((a,b)=>b.values[0]-a.values[0]).map(e=>({...e,label:featureNames[e.label]}))}:null}/>
 <details><summary>급식 커뮤니티</summary>
  {r.events?.rows.some(e=>e.label==='meal_board_view'||e.label==='meal_post_create'||e.label==='meal_comment_create'||e.label==='meal_like')?
    <Ranking title="진입과 참여" table={{...r.events,rows:r.events.rows.filter(e=>e.label.startsWith('meal_')&&e.label!=='meal_expand').map(e=>({...e,label:featureNames[e.label]}))}}/>:<p>커뮤니티 수신 미확인</p>}
 </details>
 <details><summary>수신 미확인 기능</summary><p>{Object.entries(featureNames).filter(([name])=>!r.events?.rows.some(row=>row.label===name)).map(([,label])=>label).join(' · ')||'없음'}</p></details>
 <p className="focus-note">APP91의 논술 LAB 진입에는 LAB 첫 방문이 포함됩니다. 신규 계측 전후의 기능 합계는 수집 범위가 다릅니다.</p>
 <PreviousPeriod key={key} report={r} platform={platform}/>
 <Stickiness active={r.active}/>
 <dl className="focus-metrics">{r.active.map(w=><div className="focus-metric" key={w.days}><dt>{w.days===1?'DAU':w.days===7?'WAU':'MAU'} · {w.days}일 활성 이용자</dt><dd>{w.users===null?'수집 대기':`${w.users.toLocaleString('ko-KR')}명`}</dd><small>{w.from} ~ {w.to}</small></div>)}</dl>
 <p className="focus-note">종료일 기준 1·7·30일의 GA4 활성 이용자입니다. 고유 이용자는 GA4 식별 기준으로 비회원도 포함하며, 가입 회원 수와 다릅니다. 기간별·메뉴별 이용자는 합산하지 않습니다. 당일 수치는 반영 지연이 있습니다.</p>
 {(r.thresholded||r.sampled||r.dataLoss)&&<p role="status">GA4 집계 제한 적용: {r.thresholded?'개인정보 임계값 ':''}{r.sampled?'표본 집계 ':''}{r.dataLoss?'기타 행 통합 ':''}. 전체 원장 수치가 아닙니다.</p>}
 <div className="usage-rankings"><Ranking title="메뉴 이동 TOP 10 · 고유 이용자" table={r.menusByUsers}/><Ranking title="메뉴 이동 TOP 10 · 진입 수" table={r.menusByViews} countLabel="진입 수"/></div>
 <Ranking title="자료실 인기 자료 TOP 20 · 상세 열림" table={r.materials} countLabel="상세 열림"/>
 {r.titlesUnavailable&&<p role="status">자료명 연결 실패 · 수신 횟수는 유지하며 원본 Registry ID를 표시합니다.</p>}
 <details><summary>앱 이용 집계 기준</summary><p>메뉴는 등록된 화면으로 이동한 횟수이며 단순 버튼 클릭 수가 아닙니다. 자료는 자료실에서 진입하여 상세 내용이 정상적으로 열린 횟수입니다. 동일 자료를 나중에 다시 열면 추가 집계하고, 화면 재렌더링·새로고침은 제외합니다. 앱 수집이 포함된 버전 이후의 기록만 집계하며 과거 기록을 소급 생성하지 않습니다.</p><p>속성 {r.propertyId} · 앱 스트림 {r.streamIds.join(', ')}. WEB 스트림은 제외합니다.</p></details>
 </>:null}
 </div>;
}

export function AppUsagePage(){
 const {user}=useAuth();
 const [days,setDays]=useState(7);const [now,setNow]=useState(()=>new Date());
 const range=useMemo(()=>{const today=new Date(now.getTime()+9*3600000).toISOString().slice(0,10);const end=Date.parse(today+'T00:00:00+09:00')+86400000;return {p_from:new Date(end-days*86400000).toISOString(),p_to:new Date(end).toISOString()};},[days,now]);
 return <div className="admin-stack"><form className="analytics-filter" onSubmit={e=>{e.preventDefault();setNow(new Date());}}><label>집계 기간 (KST)<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={1}>오늘</option><option value={7}>최근 7일</option><option value={30}>최근 30일</option><option value={90}>최근 90일</option></select></label><button>조회</button></form><MemberGrowth key={JSON.stringify([user?.id,days,now])} days={days} range={range}/><AppUsageReport window={range} refresh={now.toISOString()}/></div>;
}
