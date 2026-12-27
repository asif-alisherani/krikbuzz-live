"""Mocked result alert preference UI and independent wicket consent."""
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse
import json
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,1440):
  page=browser.new_page(viewport={'width':width,'height':850});errors=[];prefs={'wicketsEnabled':True,'resultsEnabled':False,'predictionOpportunitiesEnabled':False};calls=[];page.on('pageerror',lambda e:errors.append(str(e)))
  def api(r):
   path=urlparse(r.request.url).path;req=r.request
   if path=='/api/auth/login':data={'token':'result-test','user':{'id':'fan','name':'Fan','email':'fan@example.invalid','role':'FAN'}}
   elif path=='/api/matches':data={'matches':[{'id':'demo','status':'LIVE','seq':1,'oversLimit':5,'teamA':{'name':'Jaipur','short_name':'JAI'},'teamB':{'name':'Mumbai','short_name':'MUM'}}]}
   elif path=='/api/matches/demo':data={'id':'demo','status':'LIVE','seq':1,'cycle':{'number':1},'teamA':{'name':'Jaipur','shortName':'JAI'},'teamB':{'name':'Mumbai','shortName':'MUM'},'score':{'innings':1,'runs':5,'wickets':0,'legalBalls':2}}
   elif path=='/api/push/config':data={'enabled':True,'publicKey':'mock'}
   elif path=='/api/push/status':assert req.headers.get('authorization')=='Bearer result-test';data=dict(prefs)
   elif path=='/api/push/preferences':assert req.headers.get('authorization')=='Bearer result-test';payload=req.post_data_json;calls.append(payload);prefs.update(payload);data=payload
   else:return r.fulfill(status=404,json={'error':{'message':'Not found'}})
   r.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  page.route('**/api/**',api);page.add_init_script("class FakeSocket{constructor(){this.readyState=1;setTimeout(()=>this.onmessage?.({data:JSON.stringify({type:'ready',lastSeq:1})}),20)}send(){}close(){this.readyState=3;this.onclose?.()}}window.WebSocket=FakeSocket;")
  page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle');page.get_by_role('button',name='Sign in',exact=True).first.click();dialog=page.get_by_role('dialog');dialog.get_by_label('Email address').fill('fan@example.invalid');dialog.get_by_label('Password',exact=True).fill('password');dialog.get_by_role('button',name='Sign in',exact=True).click();page.get_by_role('button',name='Open account').click();page.get_by_role('button',name='Notifications & offline app').click();panel=page.locator('.result-alerts');panel.get_by_text('result alerts paused',exact=False).wait_for();panel.get_by_role('button',name='Enable result alerts on registered devices').click();panel.get_by_text('result alerts enabled',exact=False).wait_for();page.get_by_text('Result alerts enabled for registered devices.',exact=False).wait_for();assert calls[-1]=={'resultsEnabled':True} and prefs['wicketsEnabled'];panel.get_by_role('button',name='Pause result alerts on all devices').click();panel.get_by_text('result alerts paused',exact=False).wait_for();assert calls[-1]=={'resultsEnabled':False} and prefs['wicketsEnabled'];pred=page.locator('.prediction-alerts');pred.get_by_text('prediction alerts paused',exact=False).wait_for();pred.get_by_role('button',name='Enable prediction alerts on registered devices').click();pred.get_by_text('prediction alerts enabled',exact=False).wait_for();assert calls[-1]=={'predictionOpportunitiesEnabled':True};pred.get_by_role('button',name='Pause prediction alerts on all devices').click();pred.get_by_text('prediction alerts paused',exact=False).wait_for();assert calls[-1]=={'predictionOpportunitiesEnabled':False} and prefs['wicketsEnabled'];assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors;print(f'{width}px: independent result/prediction opt-in and opt-out passed');page.close()
 browser.close()
