// @vitest-environment jsdom
import {render,screen,cleanup,fireEvent} from '@testing-library/react';
import {afterEach,it,expect,vi} from 'vitest';
const auth=vi.hoisted(()=>({user:{id:'operator'},client:{rpc:vi.fn(),auth:{getSession:async()=>({data:{session:{access_token:'test'}}})}}}));
vi.mock('@/components/auth-context',()=>({useAuth:()=>auth}));
import {AppUsagePage,AppUsageReport} from './app-usage-report';
const view=()=> <AppUsageReport window={{p_from:'2026-10-31T15:00:00Z',p_to:'2026-11-05T15:00:00Z'}} refresh="1"/>;
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('unconnected never fabricates zeros or retains old menu TOP3',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({version:'ga4-app-usage-v1',state:'UNCONNECTED'}))));
 render(view());expect(await screen.findByText(/미연결 · 앱 Analytics/)).toBeVisible();expect(screen.queryByText('0명')).toBeNull();
});
it('waiting, missing dimensions, genuine zero, thresholds and unavailable title are distinct',async()=>{
 const empty={columns:['eventCount','totalUsers'],rows:[],limited:false,totalRows:0};
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({version:'ga4-app-usage-v1',state:'CONNECTED',propertyId:'396674471',streamIds:['111'],from:'2026-11-01',to:'2026-11-05',timeZone:'Asia/Seoul',fetchedAt:'2026-11-05T00:00:00Z',active:[{days:1,users:null},{days:7,users:0},{days:30,users:7}],menusByUsers:null,menusByViews:empty,materials:empty,missingDimensions:['menu_id'],thresholded:true,titlesUnavailable:true}))));
 render(view());expect(await screen.findByText('수집 대기')).toBeVisible();expect(screen.getByText('0명')).toBeVisible();expect(screen.getByText('7명')).toBeVisible();expect(screen.getAllByText(/수집 대기 · 선택 기간/)).toHaveLength(2);expect(screen.getAllByText(/미연결 · 이벤트 보고서/).length).toBeGreaterThan(0);expect(screen.getByText(/GA4 집계 제한/)).toBeVisible();
});
it('API error is not no data',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({code:'READ_UNAVAILABLE'}),{status:502})));
 render(view());expect(await screen.findByRole('alert')).toHaveTextContent('0명이라는 뜻이 아닙니다');
});

it('separates retained members from GA and suppresses small schools and immature rates',async()=>{
 auth.client.rpc.mockImplementation(async(name:string)=>({data:name==='admin_app_growth'?
 {days:7,through:'2026-12-15',members:111,new:12,previous:9,active:[0,1,2],learning:[0,0],retention:{1:[1,4]},actions:{mock:[4,2]}}:
 {schools:[{school_code:'hidden',active_users:4},{school_code:'shown',active_users:5}]}}));
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({version:'ga4-app-usage-v1',state:'UNCONNECTED'}))));
 render(<AppUsagePage/>);
 expect(await screen.findByText('25.00% (1/4)')).toBeVisible();
 expect(screen.getByText('관측 완료 대상 없음')).toBeVisible();
 expect(screen.getByText('최근 90일')).toBeInTheDocument();
 expect(screen.queryByText(/hidden/)).toBeNull();
 expect(screen.getByText(/shown/)).toBeInTheDocument();
});

it('compares adjacent equal windows with missing features left unknown',async()=>{
 const fetchReport=vi.fn(async (path:string)=>{
  const before=path.includes('from=2026-10-27');
  const events={columns:['eventCount','totalUsers'],rows:[{label:before?'calendar_expand':'meal_like',values:before?[18,9]:[7,4]}],limited:false,totalRows:1};
  return new Response(JSON.stringify({version:'ga4-app-usage-v1',state:'CONNECTED',propertyId:'123',streamIds:['111'],from:before?'2026-10-27':'2026-11-01',to:before?'2026-10-31':'2026-11-05',timeZone:'Asia/Seoul',fetchedAt:'2026-11-05T00:00:00Z',active:[],events,missingDimensions:[]}));
 });
 vi.stubGlobal('fetch',fetchReport);
 render(view());
 fireEvent.click(await screen.findByText('이전 기간과 비교'));
 expect(await screen.findByText('18 / 9')).toBeVisible();
 expect(screen.getByText('7 / 4')).toBeVisible();
 expect(fetchReport.mock.calls[1][0]).toContain('from=2026-10-27&to=2026-10-31&surface=app&platform=all');
});
