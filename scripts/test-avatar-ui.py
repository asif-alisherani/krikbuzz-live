"""Avatar account controls at mobile/desktop widths with mocked HTTP, not real storage."""
from playwright.sync_api import sync_playwright
from PIL import Image
from urllib.parse import urlparse
import io,json

uid='11111111-1111-4111-8111-111111111112';avatar=f'/api/avatars/{uid}?v=22222222-2222-4222-8222-222222222222'
image=io.BytesIO();Image.new('RGB',(20,20),'red').save(image,format='PNG');png=image.getvalue()
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,1440):
  page=browser.new_page(viewport={'width':width,'height':850});calls=[];errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  def api(route):
   req=route.request;path=urlparse(req.url).path;calls.append((path,req.method,req.headers.get('authorization')))
   if path=='/api/auth/login':data={'token':'test-token','user':{'id':uid,'name':'Avatar Fan','email':'fan@example.invalid','role':'FAN','avatarUrl':None}}
   elif path=='/api/matches':data={'matches':[{'id':'demo','status':'LIVE','seq':0,'oversLimit':5,'teamA':{'name':'Alpha','short_name':'A'},'teamB':{'name':'Beta','short_name':'B'}}]}
   elif path=='/api/matches/demo':data={'id':'demo','status':'LIVE','seq':0,'cycle':{'number':1,'rotationMode':'LEGACY'},'teamA':{'name':'Alpha','shortName':'A'},'teamB':{'name':'Beta','shortName':'B'},'score':{'innings':1,'runs':1,'wickets':0,'legalBalls':1}}
   elif path=='/api/me/avatar':data={'avatarUrl':avatar if req.method=='PUT' else None}
   elif path.startswith('/api/avatars/'):return route.fulfill(status=200,content_type='image/png',body=png)
   elif path=='/api/me/stats':data={'totalPoints':0,'scoredPredictions':0,'voidPredictions':0,'exactAccuracy':None,'matchesPlayed':0,'bestMatchRank':None}
   elif path=='/api/matches/demo/leaderboard':data={'cycle':1,'leaderboard':[]}
   else:return route.fulfill(status=404,json={'error':{'message':'Not found'}})
   route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  page.route('**/api/**',api)
  page.add_init_script("""class FakeSocket{constructor(){this.readyState=1;setTimeout(()=>this.onmessage?.({data:JSON.stringify({type:'ready',lastSeq:0})}),20)}send(){}close(){this.readyState=3;this.onclose?.()}}window.WebSocket=FakeSocket;""")
  page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle');page.get_by_role('button',name='Sign in',exact=True).first.click();dialog=page.get_by_role('dialog');dialog.get_by_label('Email address').fill('fan@example.invalid');dialog.get_by_label('Password',exact=True).fill('password');dialog.get_by_role('button',name='Sign in',exact=True).click();page.get_by_role('button',name='Open account').click()
  page.get_by_role('heading',name='Profile photo').wait_for();page.get_by_text('Your photo is publicly accessible.',exact=False).wait_for();page.get_by_label('Choose photo').set_input_files({'name':'photo.png','mimeType':'image/png','buffer':png});page.get_by_role('button',name='Upload photo').click();page.get_by_text('Profile photo updated.').wait_for();assert page.locator('.account-avatar img').count()==1;assert page.locator('.header-avatar img').count()==1
  page.get_by_role('button',name='Remove photo').click();page.get_by_text('Profile photo removed.').wait_for();assert page.locator('.account-avatar img').count()==0
  assert ('/api/me/avatar','PUT','Bearer test-token') in calls;assert ('/api/me/avatar','DELETE','Bearer test-token') in calls;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors
  print(f'{width}px: upload, public-photo warning, display and removal passed (mocked HTTP)');page.close()
 browser.close()
