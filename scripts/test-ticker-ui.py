"""Mocked cross-app ticker, sequence/transition and stale-state browser checks."""
from playwright.sync_api import sync_playwright
import json

with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,1440):
  page=browser.new_page(viewport={'width':width,'height':800},reduced_motion='reduce');errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  snapshot={'id':'demo','status':'LIVE','seq':1,'cycle':{'number':1},'teamA':{'name':'Jaipur','shortName':'JAI'},'teamB':{'name':'Mumbai','shortName':'MUM'},'score':{'innings':1,'runs':5,'wickets':0,'legalBalls':2}}
  def api(route):
   path=route.request.url.split('?')[0]
   if path.endswith('/api/matches'): data={'matches':[{'id':'demo','status':'LIVE','seq':1,'oversLimit':5,'teamA':{'name':'Jaipur','short_name':'JAI'},'teamB':{'name':'Mumbai','short_name':'MUM'}}]}
   elif path.endswith('/api/matches/demo'):data=snapshot
   elif path.endswith('/api/matches/demo/history'):data={'matches':[],'nextCursor':None}
   elif path.endswith('/api/matches/demo/history/teams'):data={'teams':[]}
   elif path.endswith('/api/matches/demo/scorecard'):data={'seq':3,'cycle':{'number':2},'innings':[]}
   else:return route.fulfill(status=404,json={'error':{'message':'Not found'}})
   route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  page.route('**/api/**',api)
  page.add_init_script('''window.sockets=[];class FakeSocket{constructor(){window.sockets.push(this);this.readyState=1;setTimeout(()=>this.onmessage?.({data:JSON.stringify({type:'ready'})}),30)}send(){}close(){this.readyState=3;this.onclose?.()}}window.WebSocket=FakeSocket;window.emit=(x)=>window.sockets.at(-1).onmessage({data:JSON.stringify(x)});''')
  page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle');ticker=page.get_by_label('Simulated match ticker');ticker.get_by_text('Live simulation').wait_for();assert '5/0 · 0.2 overs' in ticker.inner_text();assert 'JAI vs MUM' in ticker.inner_text()
  page.evaluate("emit({type:'ball',seq:2,cycle:1,innings:1,score:{runs:9,wickets:0,legalBalls:3,inningsComplete:false}})");ticker.get_by_text('9/0 · 0.3 overs').wait_for()
  nav=page.locator('nav[aria-label="Mobile navigation"]' if width<=760 else 'nav[aria-label="Main navigation"]');nav.get_by_role('button',name='Account',exact=True).click();assert ticker.is_visible();assert '9/0' in ticker.inner_text()
  page.evaluate("window.sockets.at(-1).onclose()");ticker.get_by_text('Reconnecting').wait_for();assert '9/0' in ticker.inner_text()
  # Reconnection takes a fresh snapshot. Simulate a cycle transition and a fresh, new-cycle response.
  page.wait_for_function('window.sockets.length>=2');ticker.get_by_text('Live simulation').wait_for()
  snapshot.update({'seq':3,'cycle':{'number':2},'score':{'innings':3,'runs':0,'wickets':0,'legalBalls':0}})
  page.evaluate("emit({type:'ball',seq:3,cycle:1,innings:2,score:{runs:30,wickets:2,legalBalls:6,inningsComplete:true}})")
  ticker.get_by_text('0/0 · 0.0 overs').wait_for();assert '30/2' not in ticker.inner_text();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors
  print(f'{width}px: cross-app ticker, sequence, reconnect and cycle refresh passed');page.close()
 browser.close()
