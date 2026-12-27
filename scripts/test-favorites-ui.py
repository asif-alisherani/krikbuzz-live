"""Fan follow/unfollow and private account list with mocked HTTP, mobile and desktop."""
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse
import json,re
team={'id':'11111111-1111-4111-8111-111111111111','name':'Jaipur Royals','shortName':'JAI','city':'Jaipur','active':True,'fictional':True}
player={'id':'22222222-2222-4222-8222-222222222222','name':'Aarav Rathore','role':'ALL_ROUNDER','jerseyNumber':18,'battingStyle':'RIGHT','bowlingStyle':'SPIN','active':True}
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,1440):
  page=browser.new_page(viewport={'width':width,'height':850});errors=[];follow={'teams':[],'players':[]};rate=[True];calls=[];page.on('pageerror',lambda e:errors.append(str(e)))
  def api(r):
   path=urlparse(r.request.url).path;method=r.request.method;auth=r.request.headers.get('authorization');calls.append((path,method,auth))
   if path=='/api/auth/login':data={'token':'favorite-test-token','user':{'id':'fan-1','name':'Fan','email':'fan@example.invalid','role':'FAN'}}
   elif path=='/api/matches':data={'matches':[{'id':'demo','status':'LIVE','seq':0,'oversLimit':5,'teamA':{'name':'Jaipur','short_name':'JAI'},'teamB':{'name':'Mumbai','short_name':'MUM'}}]}
   elif path=='/api/matches/demo':data={'id':'demo','status':'LIVE','seq':0,'cycle':{'number':1},'teamA':{'name':'Jaipur','shortName':'JAI'},'teamB':{'name':'Mumbai','shortName':'MUM'},'score':{'innings':1,'runs':0,'wickets':0,'legalBalls':0}}
   elif path=='/api/profiles/teams':data={'teams':[team],'nextCursor':None}
   elif path==f"/api/profiles/teams/{team['id']}":data={'team':team,'stats':{'matches':1,'won':1,'lost':0,'tied':0},'players':[player],'rosterTruncated':False}
   elif path==f"/api/profiles/players/{player['id']}":data={'player':player,'currentTeam':team,'stats':{'matches':1,'runs':5,'ballsFaced':4,'strikeRate':125,'wickets':1,'ballsBowled':6,'runsConceded':5,'economy':5,'highestRecorded':5},'recent':[]}
   elif path=='/api/me/favorites':
    assert auth=='Bearer favorite-test-token';data={'teams':follow['teams'],'players':follow['players'],'limitPerType':50,'notificationsEnabledByFollowing':False}
   elif path.startswith('/api/me/favorites/'):
    assert auth=='Bearer favorite-test-token';kind=path.split('/')[-2];entity=team if kind=='teams' else player
    if method=='PUT' and rate[0]:rate[0]=False;return r.fulfill(status=429,headers={'Retry-After':'30','Content-Type':'application/json'},body=json.dumps({'error':{'message':'Rate limited'}}))
    if method=='PUT':follow[kind]=[{**entity,'teamName':team['name']}];data={'following':True}
    elif method=='DELETE':follow[kind]=[];data={'following':False}
    else:return r.fulfill(status=405)
   elif path=='/api/me/stats':data={'totalPoints':0,'scoredPredictions':0,'exactAccuracy':None,'bestMatchRank':None,'matchesPlayed':0,'voidPredictions':0}
   elif path=='/api/me/achievements':data={'streak':{'current':0,'best':0},'badges':[]}
   else:return r.fulfill(status=404,json={'error':{'message':'Not found'}})
   r.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  page.route('**/api/**',api);page.add_init_script("class FakeSocket{constructor(){this.readyState=1;setTimeout(()=>this.onmessage?.({data:JSON.stringify({type:'ready',lastSeq:0})}),20)}send(){}close(){this.readyState=3;this.onclose?.()}}window.WebSocket=FakeSocket;")
  page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle')
  if width<=760:page.get_by_role('button',name='Open menu').click();nav=page.get_by_role('dialog',name='Navigation menu')
  else:nav=page.get_by_role('navigation',name='Main navigation')
  nav.get_by_role('button',name='Teams & players').click();page.get_by_role('button',name='Jaipur Royals',exact=False).click();page.get_by_role('button',name='Sign in to follow').click();d=page.get_by_role('dialog');d.get_by_label('Email address').fill('fan@example.invalid');d.get_by_label('Password',exact=True).fill('password');d.get_by_role('button',name='Sign in',exact=True).click();page.get_by_role('button',name='Follow team',exact=True).click();page.get_by_text('Try again in 30 seconds.',exact=False).wait_for();page.get_by_role('button',name='Follow team',exact=True).click();page.get_by_role('button',name='Following · Unfollow').wait_for();assert page.get_by_role('button',name='Following · Unfollow').get_attribute('aria-pressed')=='true'
  page.get_by_role('button',name='Aarav Rathore',exact=False).click();page.get_by_role('button',name='Follow player',exact=True).click();page.get_by_role('button',name='Following · Unfollow').wait_for();page.get_by_role('button',name='Open account').click();panel=page.locator('.favorites-panel');panel.get_by_role('heading',name='Favorite teams & players').wait_for();panel.get_by_role('button',name=re.compile('^Jaipur Royals')).wait_for();panel.get_by_role('button',name=re.compile('^Aarav Rathore')).wait_for();assert 'does not enable notifications' in panel.inner_text()
  panel.get_by_role('button',name=re.compile('^Jaipur Royals')).click();page.get_by_role('button',name='Following · Unfollow').click();page.get_by_role('button',name='Follow team',exact=True).wait_for();page.get_by_role('button',name='Open account').click();panel=page.locator('.favorites-panel');panel.get_by_text('No teams followed.').wait_for();assert panel.get_by_role('button',name=re.compile('^Aarav Rathore')).count()==1;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.get_by_role('button',name='Sign out',exact=True).click();assert page.locator('.favorites-panel').count()==0;assert not errors,errors;print(f'{width}px: guest sign-in, follow, rate-limit message, favorites and unfollow passed (mocked APIs)');page.close()
 browser.close()
