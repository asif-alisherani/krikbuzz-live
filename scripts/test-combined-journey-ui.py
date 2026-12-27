"""One synthetic fan journey across features. Mocked HTTP/WebSocket; not backend E2E."""
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse
import json, os

team={'id':'a','name':'Jaipur Royals','shortName':'JAI','city':'Jaipur','description':'Fictional team.','active':True,'fictional':True}
player={'id':'p1','name':'Aarav Rathore','role':'ALL_ROUNDER','jerseyNumber':18,'battingStyle':'RIGHT_HANDED','bowlingStyle':'SPIN','active':True}
innings={'id':'i1','inningsNo':1,'ordinal':1,'status':'LIVE','battingTeam':{'name':'Jaipur','short_name':'JAI'},'bowlingTeam':{'name':'Mumbai'},'runs':5,'wickets':0,'legalBalls':2,'overs':'0.2','runRate':15,'target':None,'currentBowlerId':None,'batting':[],'bowling':[],'extras':{'total':0,'wides':0,'noBalls':0},'fallOfWickets':[],'yetToBat':[]}
with sync_playwright() as p:
 engine=os.getenv('BROWSER','chromium'); browser=getattr(p,engine).launch(); page=browser.new_page(viewport={'width':1280,'height':850}); page.set_default_timeout(7000)
 errors=[];calls=[];choice=[None];page.on('pageerror',lambda e:errors.append(str(e)))
 def api(r):
  req=r.request;path=urlparse(req.url).path;calls.append((path,req.method))
  if path=='/api/auth/login':d={'token':'journey-token','user':{'id':'fan-1','name':'Fan','email':'fan@example.invalid','role':'FAN'}}
  elif path=='/api/matches':d={'matches':[{'id':'demo','status':'LIVE','seq':1,'oversLimit':5,'teamA':{'name':'Jaipur','short_name':'JAI'},'teamB':{'name':'Mumbai','short_name':'MUM'}}]}
  elif path=='/api/matches/demo':d={'id':'demo','status':'LIVE','seq':1,'cycle':{'number':2},'teamA':{'name':'Jaipur','shortName':'JAI'},'teamB':{'name':'Mumbai','shortName':'MUM'},'score':{'innings':3,'runs':5,'wickets':0,'legalBalls':2}}
  elif path=='/api/matches/demo/scorecard':d={'seq':1,'cycle':{'number':2,'oversLimit':5},'innings':[innings]}
  elif path=='/api/matches/demo/commentary':d={'commentary':[]}
  elif path=='/api/matches/demo/custom-poll/me':d={'cycle':2,'choice':choice[0]}
  elif path=='/api/matches/demo/custom-poll/vote':
   assert req.headers.get('authorization')=='Bearer journey-token'; choice[0]=req.post_data_json['choice'] if req.method=='PUT' else None;d={'cycle':2,'choice':choice[0]}
  elif path=='/api/matches/demo/custom-poll':d={'cycle':2,'available':True,'locked':choice[0] is not None,'question':'Who hits the next boundary?','options':[{'index':0,'name':'Aarav','votes':int(choice[0]==0)},{'index':1,'name':'Ravi','votes':int(choice[0]==1)}]}
  elif path=='/api/matches/demo/analytics':d={'cycle':{'number':2},'innings':[{'inningsNo':1,'team':{'name':'Jaipur'},'wicketStands':[{'wicket':1,'runs':5,'legalBalls':2,'end':'ONGOING'}],'batterPartnerships':[{'wicket':1,'batters':[{'name':'Aarav Rathore'},{'name':'Ravi Singh'}]}],'overs':[{'over':1,'runs':5,'cumulativeRuns':5,'wickets':0,'legalBalls':2,'deliveries':2,'partial':True,'rollingAverage':None}]}]}
  elif path=='/api/me/progress':
   assert req.headers.get('authorization')=='Bearer journey-token';d={'level':2,'xp':125,'levelProgress':25,'utcDay':'2026-12-20','challenges':[{'id':'p','title':'Make a prediction','progress':1,'target':1,'completed':True,'rewardXp':25}],'note':'Virtual rewards only.'}
  elif path=='/api/profiles/teams':d={'teams':[team],'nextCursor':None}
  elif path=='/api/profiles/teams/a':d={'team':team,'stats':{'matches':4,'won':2,'lost':1,'tied':1},'players':[player],'rosterTruncated':False}
  elif path=='/api/profiles/players/p1':d={'player':player,'currentTeam':team,'stats':{'matches':4,'runs':64,'ballsFaced':40,'strikeRate':160,'wickets':3,'ballsBowled':30,'runsConceded':35,'economy':7,'highestRecorded':29},'recent':[{'matchId':'demo','matchNumber':9,'completedAt':'2026-12-20T12:00:00Z','resultText':'Jaipur won','runs':29,'wickets':1}]}
  else:return r.fulfill(status=404,json={'error':{'message':'Not found'}})
  r.fulfill(status=200,content_type='application/json',body=json.dumps(d))
 page.route('**/api/**',api);page.add_init_script("localStorage.setItem('krikbuzz-language','en');class FakeSocket{constructor(){this.readyState=1;setTimeout(()=>this.onmessage?.({data:JSON.stringify({type:'ready',lastSeq:1})}),20)}send(){}close(){this.readyState=3}}window.WebSocket=FakeSocket;")
 page.goto('http://localhost:5173',wait_until='domcontentloaded');page.get_by_role('button',name='Sign in',exact=True).first.click();d=page.get_by_role('dialog');d.get_by_label('Email address').fill('fan@example.invalid');d.get_by_label('Password',exact=True).fill('password');d.get_by_role('button',name='Sign in',exact=True).click();page.get_by_role('button',name='Open account').click();progress=page.locator('.fan-progress');progress.get_by_role('heading',name='XP and daily challenges').wait_for();progress.get_by_text('125',exact=True).wait_for();progress.get_by_text('Completed',exact=True).wait_for()
 page.get_by_role('button',name='Home',exact=True).first.click();page.get_by_role('button',name='View match').first.click();poll=page.locator('.custom-poll');poll.get_by_role('heading',name='Who hits the next boundary?').wait_for();poll.get_by_role('button',name='Aarav',exact=False).click();page.wait_for_function("document.querySelector('.custom-poll button[aria-pressed=true]')?.textContent.includes('Aarav')");assert choice[0]==0
 page.get_by_role('button',name='Analytics',exact=True).click();page.get_by_role('region',name='Jaipur wicket partnerships').get_by_text('Aarav Rathore & Ravi Singh').wait_for()
 page.get_by_role('navigation',name='Main navigation').get_by_role('button',name='Teams & players').click();page.get_by_role('button',name='Jaipur Royals',exact=False).click();page.get_by_role('button',name='Aarav Rathore',exact=False).click();page.get_by_role('heading',name='Aarav Rathore').wait_for();page.get_by_text('160.00').wait_for();page.get_by_text('Jaipur won',exact=False).wait_for()
 assert not errors,errors;assert ('/api/me/progress','GET') in calls and ('/api/matches/demo/custom-poll/vote','PUT') in calls
 print(f'{engine}: combined fan journey passed (synthetic mocked APIs; not real end-to-end)');browser.close()
