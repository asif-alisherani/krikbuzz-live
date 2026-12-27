"""Mocked admin roster, overview and audited avatar-removal controls."""
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse
from PIL import Image
import io,json

uid='11111111-1111-4111-8111-111111111112';version='22222222-2222-4222-8222-222222222222';team='33333333-3333-4333-8333-333333333333';avatar=f'/api/avatars/{uid}?v={version}'
image=io.BytesIO();Image.new('RGB',(16,16),'red').save(image,format='PNG');png=image.getvalue()
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,1440):
  page=browser.new_page(viewport={'width':width,'height':850});errors=[];calls=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
  def api(route):
   req=route.request;path=urlparse(req.url).path;calls.append((path,req.method,req.headers.get('authorization'),req.post_data))
   if path=='/api/auth/login':data={'token':'admin-token','user':{'id':'admin-1','name':'Admin','email':'admin@example.invalid','role':'ADMIN'}}
   elif path=='/api/matches':data={'matches':[{'id':'demo','status':'LIVE','seq':0,'oversLimit':5,'teamA':{'name':'Alpha','short_name':'A'},'teamB':{'name':'Beta','short_name':'B'}}]}
   elif path=='/api/matches/demo':data={'id':'demo','status':'LIVE','seq':0,'cycle':{'number':1,'rotationMode':'LEGACY'},'teamA':{'name':'Alpha','shortName':'A'},'teamB':{'name':'Beta','shortName':'B'},'score':{'innings':1,'runs':1,'wickets':0,'legalBalls':1}}
   elif path=='/api/matches/demo/leaderboard':data={'cycle':1,'leaderboard':[]}
   elif path=='/api/admin/status':data={'simulator':{'running':True},'match':{'lastSeq':0,'lastBallAt':None},'queues':{'pendingBallEvents':0,'pendingAiJobs':0,'failedAiJobs':0},'redis':'connected'}
   elif path=='/api/admin/overview':data={'fixture':{'cycle':1,'innings':1,'rotationMode':'ROTATED','details':{'venue':'Arena','pitch':'BALANCED','toss_decision':'BAT'},'teams':[{'team_name_snapshot':'Alpha'},{'team_name_snapshot':'Beta'}]},'teams':[{'id':team,'name':'Alpha','active':True,'fictional':True,'activePlayers':18,'playerCount':18}],'teamsTruncated':False,'queues':[{'eventType':'BALL_COMMITTED','pending':2,'maxAttempts':1}],'provider':{'configured':True,'status':'CONFIGURED_UNVERIFIED'},'databaseBytes':1048576,'recentMatches':[]}
   elif path==f'/api/admin/teams/{team}/players':data={'team':{'name':'Alpha'},'players':[{'id':'p1','name':'Roster Player','role':'BATTER','active':True,'battingSkill':70,'bowlingSkill':65}],'truncated':False}
   elif path=='/api/admin/avatars':data={'avatars':[{'userId':uid,'name':'Fan One','active':True,'role':'FAN','version':version,'avatarUrl':avatar}],'nextCursor':None}
   elif path.startswith('/api/avatars/'):return route.fulfill(status=200,content_type='image/png',body=png)
   elif path==f'/api/admin/avatars/{uid}/remove':data={'status':'removed'}
   elif path=='/api/admin/audit':data={'events':[{'id':'audit-1','adminId':'admin-1','targetUserId':uid,'action':'AVATAR_REMOVED','reason':'Reported unsafe image','createdAt':'2026-12-20T12:00:00Z'}]}
   else:return route.fulfill(status=404,json={'error':{'message':'Not found'}})
   route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  page.route('**/api/**',api);page.add_init_script("""class FakeSocket{constructor(){this.readyState=1;setTimeout(()=>this.onmessage?.({data:JSON.stringify({type:'ready',lastSeq:0})}),20)}send(){}close(){this.readyState=3;this.onclose?.()}}window.WebSocket=FakeSocket;""")
  page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle');page.get_by_role('button',name='Sign in',exact=True).first.click();dialog=page.get_by_role('dialog');dialog.get_by_label('Email address').fill('admin@example.invalid');dialog.get_by_label('Password',exact=True).fill('password');dialog.get_by_role('button',name='Sign in',exact=True).click();page.get_by_role('button',name='Open account').wait_for()
  if width<761:page.get_by_role('button',name='Open menu').click();nav=page.get_by_role('dialog',name='Navigation menu')
  else:nav=page.get_by_role('navigation',name='Main navigation')
  nav.get_by_role('button',name='Admin operations').click();page.get_by_role('heading',name='Operations').wait_for();page.get_by_text('Configured · not verified').wait_for();page.get_by_label('Team roster').select_option(team);page.get_by_text('Roster Player',exact=False).wait_for()
  page.get_by_role('button',name='Load / refresh').click();page.get_by_text('Fan One').wait_for();page.get_by_label('Removal reason').fill('Reported unsafe image');page.get_by_role('button',name='Remove photo').click();page.get_by_text('Photo removed. Refresh the list to continue reviewing.').wait_for();page.get_by_role('button',name='Load audit').click();page.get_by_text('Reported unsafe image',exact=True).wait_for()
  removal=[c for c in calls if c[0].endswith('/remove') and c[1]=='POST'];assert len(removal)==1 and removal[0][2]=='Bearer admin-token';assert json.loads(removal[0][3])=={'expectedVersion':version,'reason':'Reported unsafe image'}
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors;print(f'{width}px: admin overview, roster, removal and audit passed (mocked APIs)');page.close()
 browser.close()
