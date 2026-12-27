"""Completed-match summary at rollover and in archive, with mocked APIs."""
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse
import json
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,1440):
  page=browser.new_page(viewport={'width':width,'height':850});errors=[];ready=[False];page.on('pageerror',lambda e:errors.append(str(e)))
  def api(r):
   path=urlparse(r.request.url).path
   if path=='/api/matches':data={'matches':[{'id':'demo','status':'LIVE','seq':1,'oversLimit':5,'teamA':{'name':'Jaipur','short_name':'JAI'},'teamB':{'name':'Mumbai','short_name':'MUM'}}]}
   elif path=='/api/matches/demo':data={'id':'demo','status':'LIVE','seq':1,'cycle':{'number':1},'teamA':{'name':'Jaipur','shortName':'JAI'},'teamB':{'name':'Mumbai','shortName':'MUM'},'score':{'innings':1,'runs':10,'wickets':1,'legalBalls':6}}
   elif path=='/api/matches/demo/history':data={'matches':[{'matchNumber':1,'status':'COMPLETED','completedAt':'2026-12-20T12:00:00Z','result':'TEAM_A_WIN','resultText':'Jaipur won by 5 runs','winnerTeamId':'a','innings':[]}],'nextCursor':None}
   elif path=='/api/matches/demo/history/teams':data={'teams':[]}
   elif path=='/api/matches/demo/history/1/scorecard':data={'cycle':{'number':1,'status':'COMPLETED','result':'TEAM_A_WIN','resultText':'Jaipur won by 5 runs','winnerTeamId':'a','oversLimit':5,'fixture':None},'innings':[{'id':'i1','battingTeam':{'id':'a','name':'Jaipur'},'runs':25,'wickets':2,'overs':'2.0'},{'id':'i2','battingTeam':{'id':'b','name':'Mumbai'},'runs':20,'wickets':3,'overs':'2.0'}]}
   elif path=='/api/matches/demo/history/1/summary':
    data={'cycle':1,'available':True,'text':'Jaipur scored 25/2; Mumbai replied with 20/3. Jaipur won by 5 runs.','source':'AI_ASSISTED' if ready[0] else 'FACTUAL','aiPending':not ready[0]}
   else:return r.fulfill(status=404,json={'error':{'message':'Not found'}})
   r.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  page.route('**/api/**',api);page.add_init_script("class FakeSocket{constructor(){window.sock=this;this.readyState=1;setTimeout(()=>this.onmessage?.({data:JSON.stringify({type:'ready',lastSeq:1})}),20)}send(){}close(){this.readyState=3;this.onclose?.()}}window.WebSocket=FakeSocket;")
  page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle');page.wait_for_function('typeof window.sock?.onmessage === \"function\"');page.evaluate("window.sock.onmessage({data:JSON.stringify({type:'ball',seq:2,cycle:1,innings:2,score:{runs:20,wickets:3,legalBalls:12,inningsComplete:true},lifecycle:[{type:'MATCH_COMPLETED',cycle:1,resultText:'Jaipur won by 5 runs'}]})})")
  notice=page.get_by_label('Completed match result');notice.get_by_role('heading',name='Match summary').wait_for();notice.get_by_text('Jaipur scored 25/2',exact=False).wait_for();notice.get_by_text('AI presentation is pending.',exact=False).wait_for();ready[0]=True;notice.get_by_text('AI-assisted presentation',exact=False).wait_for(timeout=8000);notice.get_by_role('button',name='View result').click();page.get_by_role('heading',name='Match summary').wait_for();page.get_by_text('AI-assisted presentation',exact=False).wait_for();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors;print(f'{width}px: end-of-match and archive summary passed');page.close()
 browser.close()
