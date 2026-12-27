"""Mocked browser regression for private history, filters and recorded highlights."""
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse,parse_qs
import json

with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,1440):
  page=browser.new_page(viewport={'width':width,'height':850});errors=[];calls=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  def api(route):
   req=route.request;u=urlparse(req.url);q=parse_qs(u.query);calls.append((u.path,q,req.headers.get('authorization')))
   if u.path=='/api/auth/login': data={'token':'test-token','user':{'id':'fan-1','name':'History Fan','email':'fan@example.invalid','role':'FAN'}}
   elif u.path=='/api/matches': data={'matches':[{'id':'demo','status':'LIVE','seq':0,'oversLimit':5,'teamA':{'name':'Alpha','short_name':'A'},'teamB':{'name':'Beta','short_name':'B'}}]}
   elif u.path=='/api/matches/demo': data={'id':'demo','status':'LIVE','seq':0,'cycle':{'number':2,'rotationMode':'LEGACY'},'teamA':{'name':'Alpha','shortName':'A'},'teamB':{'name':'Beta','shortName':'B'},'score':{'innings':3,'runs':1,'wickets':0,'legalBalls':1}}
   elif u.path=='/api/me/stats': data={'scope':'COMPLETED_MATCHES','scoredPredictions':3,'voidPredictions':1,'exactPredictions':2,'exactAccuracy':66.67,'totalPoints':23,'matchesPlayed':2,'bestMatchRank':1}
   elif u.path=='/api/me/predictions': data={'predictions':[{'id':'p1','matchId':'demo','matchNumber':1,'inningsNo':1,'over':1,'bucket':'6-10','status':'SCORED','points':10,'actualRuns':8,'matchRank':1}],'nextCursor':None}
   elif u.path=='/api/matches/demo/leaderboard': data={'cycle':2,'leaderboard':[]}
   elif u.path=='/api/matches/demo/history':
    data={'matches':[{'matchNumber':1,'status':'COMPLETED','completedAt':'2026-12-20T12:00:00Z','result':'TIE','resultText':'Match tied','winnerTeamId':None,'innings':[{'inningsNo':1,'team':{'id':'t1','name':'Alpha'},'runs':18,'wickets':1,'overs':'1.0'}]}] if q.get('result')!=['DECIDED'] else [],'nextCursor':None}
   elif u.path=='/api/matches/demo/history/1/scorecard': data={'cycle':{'number':1,'result':'TIE','resultText':'Match tied','oversLimit':5},'innings':[]}
   elif u.path=='/api/matches/demo/history/1/highlights': data={'highlights':[{'seq':8,'inningsNo':2,'over':1,'ball':2,'type':'WICKET','batRuns':0,'batter':'Recorded Batter','bowler':'Recorded Bowler','score':{'runs':12,'wickets':1},'extraType':None}],'nextCursor':None}
   else: return route.fulfill(status=404,json={'error':{'message':'Not found'}})
   route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  page.route('**/api/**',api)
  page.add_init_script("""class FakeSocket{constructor(){this.readyState=1;setTimeout(()=>this.onmessage?.({data:JSON.stringify({type:'ready',lastSeq:0})}),20)}send(){}close(){this.readyState=3;this.onclose?.()}}window.WebSocket=FakeSocket;""")
  page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle');page.get_by_role('button',name='Sign in',exact=True).first.click()
  dialog=page.get_by_role('dialog');dialog.get_by_label('Email address').fill('fan@example.invalid');dialog.get_by_label('Password',exact=True).fill('password');dialog.get_by_role('button',name='Sign in',exact=True).click();page.get_by_role('button',name='Open account').wait_for()
  if width<761: page.get_by_role('button',name='Open menu').click();nav=page.get_by_role('dialog',name='Navigation menu')
  else: nav=page.get_by_role('navigation',name='Main navigation')
  nav.get_by_role('button',name='My predictions').click();page.get_by_role('heading',name='My predictions').wait_for();page.get_by_text('66.67%').wait_for();page.get_by_text('Match rank #1').wait_for()
  assert any(path=='/api/me/predictions' and auth=='Bearer test-token' for path,_,auth in calls)
  page.get_by_role('button',name='View match').click();page.get_by_role('button',name='Highlights',exact=True).click();page.get_by_text('Recorded Batter dismissed').wait_for();page.get_by_text('Innings 2 · Bowler: Recorded Bowler · 12/1').wait_for()
  if width<761: page.get_by_role('button',name='Open menu').click();nav=page.get_by_role('dialog',name='Navigation menu')
  else: nav=page.get_by_role('navigation',name='Main navigation')
  nav.get_by_role('button',name='Match history').click();page.get_by_role('heading',name='Match history').wait_for();page.get_by_label('Filter by result').select_option('DECIDED');page.get_by_text('No completed matches match these filters.').wait_for();page.get_by_label('Filter by result').select_option('TIE');page.get_by_role('button',name='View match').wait_for()
  page.get_by_label('Filter by match number').fill('1');page.get_by_role('button',name='Apply').click();page.wait_for_function("() => document.querySelector('input[aria-label=\"Filter by match number\"]').value === '1'")
  assert any(path.endswith('/history') and q.get('result')==['TIE'] for path,q,_ in calls)
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors
  print(f'{width}px: private history, stats, recorded highlights and result filter passed (mocked APIs)');page.close()
 browser.close()
