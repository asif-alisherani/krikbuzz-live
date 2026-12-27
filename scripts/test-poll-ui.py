"""Fixed fan-poll and private clearing UI, using mocked APIs."""
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse,parse_qs
import json
innings={'id':'i1','inningsNo':1,'ordinal':1,'status':'LIVE','battingTeam':{'name':'Jaipur','short_name':'JAI'},'bowlingTeam':{'name':'Mumbai'},'runs':5,'wickets':0,'legalBalls':2,'overs':'0.2','runRate':15,'target':None,'currentBowlerId':None,'batting':[],'bowling':[],'extras':{'total':0,'wides':0,'noBalls':0},'fallOfWickets':[],'yetToBat':[]}
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,1440):
  page=browser.new_page(viewport={'width':width,'height':850});errors=[];vote=[None];limited=[True];page.on('pageerror',lambda e:errors.append(str(e)))
  def api(route):
   req=route.request;path=urlparse(req.url).path
   if path=='/api/auth/login':data={'token':'poll-test','user':{'id':'fan','name':'Fan','email':'fan@example.invalid','role':'FAN'}}
   elif path=='/api/matches':data={'matches':[{'id':'demo','status':'LIVE','seq':1,'oversLimit':5,'teamA':{'name':'Jaipur','short_name':'JAI'},'teamB':{'name':'Mumbai','short_name':'MUM'}}]}
   elif path=='/api/matches/demo':data={'id':'demo','status':'LIVE','seq':1,'cycle':{'number':2},'teamA':{'name':'Jaipur','shortName':'JAI'},'teamB':{'name':'Mumbai','shortName':'MUM'},'score':{'innings':3,'runs':5,'wickets':0,'legalBalls':2}}
   elif path=='/api/matches/demo/scorecard':data={'seq':1,'cycle':{'number':2,'oversLimit':5},'innings':[innings]}
   elif path=='/api/matches/demo/commentary':data={'commentary':[]}
   elif path=='/api/matches/demo/poll/me':assert req.headers.get('authorization')=='Bearer poll-test';data={'cycle':2,'choice':vote[0]}
   elif path=='/api/me/poll-votes':assert req.method=='DELETE' and req.headers.get('authorization')=='Bearer poll-test';vote[0]=None;data={'removed':True}
   elif path=='/api/matches/demo/poll':
    if req.method=='DELETE':assert req.headers.get('authorization')=='Bearer poll-test' and parse_qs(urlparse(req.url).query).get('cycle')==['2'];vote[0]=None;data={'cycle':2,'choice':None}
    elif req.method=='PUT':
     assert req.headers.get('authorization')=='Bearer poll-test';body=req.post_data_json;assert body['cycle']==2
     if limited[0]:limited[0]=False;return route.fulfill(status=429,json={'error':{'message':'Too many poll requests. Try again later.'}})
     vote[0]=body['choice'];data={'cycle':2,'choice':vote[0]}
    else:data={'cycle':2,'question':'Who will win?','options':[{'choice':key,'name':name,'teamId':None if key=='TIE' else key,'votes':int(vote[0]==key)} for key,name in [('FIRST','Jaipur'),('SECOND','Mumbai'),('TIE','Tie')]]}
   elif path=='/api/matches/demo/reactions':data={'cycle':2,'counts':{'CHEER':0,'APPLAUSE':0,'SURPRISE':0}}
   elif path=='/api/matches/demo/reactions/me':data={'cycle':2,'reaction':None}
   elif path=='/api/matches/demo/win-probability':data={'available':False}
   else:return route.fulfill(status=404,json={'error':{'message':'Not found'}})
   route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  page.route('**/api/**',api);page.add_init_script("class FakeSocket{constructor(){this.readyState=1;setTimeout(()=>this.onmessage?.({data:JSON.stringify({type:'ready',lastSeq:1})}),20)}send(){}close(){this.readyState=3;this.onclose?.()}}window.WebSocket=FakeSocket;")
  page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle');page.get_by_role('button',name='View match').first.click();panel=page.locator('.match-poll');panel.get_by_role('heading',name='Fan poll: Who will win?').wait_for();panel.get_by_role('button',name='Jaipur',exact=False).click();dialog=page.get_by_role('dialog');dialog.get_by_label('Email address').fill('fan@example.invalid');dialog.get_by_label('Password',exact=True).fill('password');dialog.get_by_role('button',name='Sign in',exact=True).click();panel.get_by_role('button',name='Jaipur',exact=False).click();panel.get_by_text('Too many poll requests.',exact=False).wait_for();panel.get_by_role('button',name='Tie',exact=False).click();page.wait_for_function("document.querySelector('.match-poll button[aria-pressed=true]')?.textContent.includes('Tie')");panel.get_by_role('button',name='Mumbai',exact=False).click();page.wait_for_function("document.querySelector('.match-poll button[aria-pressed=true]')?.textContent.includes('Mumbai')");panel.get_by_role('button',name='Mumbai',exact=False).click();page.wait_for_function("!document.querySelector('.match-poll button[aria-pressed=true]')");assert vote[0] is None;panel.get_by_role('button',name='Tie',exact=False).click();page.wait_for_function("document.querySelector('.match-poll button[aria-pressed=true]')?.textContent.includes('Tie')");page.get_by_role('button',name='Open account').click();privacy=page.locator('.poll-privacy');privacy.get_by_role('button',name='Clear my poll votes…').click();privacy.get_by_role('button',name='Cancel').click();assert vote[0]=='TIE';privacy.get_by_role('button',name='Clear my poll votes…').click();privacy.get_by_role('button',name='Confirm clear poll votes').click();privacy.get_by_text('Your saved poll votes were removed.',exact=False).wait_for();assert vote[0] is None;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors;print(f'{width}px: sign in, vote, change, remove, rate limit and clear passed');page.close()
 browser.close()
