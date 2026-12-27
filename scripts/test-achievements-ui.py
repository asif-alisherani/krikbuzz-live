"""Private achievement states at mobile and desktop widths, with mocked HTTP."""
from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,1440):
  page=browser.new_page(viewport={'width':width,'height':850});errors=[];calls=[];fail=[True];page.on('pageerror',lambda e:errors.append(str(e)))
  def route(r):
   path=r.request.url.split('?')[0];auth=r.request.headers.get('authorization');calls.append((path,auth))
   if path.endswith('/api/auth/login'):data={'token':'test-token','user':{'id':'fan-1','name':'Fan','email':'fan@example.invalid','role':'FAN'}}
   elif path.endswith('/api/me/achievements'):
    assert auth=='Bearer test-token'
    if fail[0]:return r.fulfill(status=503,json={'error':{'message':'temporarily unavailable'}})
    data={'scope':'COMPLETED_MATCHES','streak':{'current':2,'best':5},'badges':[{'id':'on-fire','name':'On Fire','description':'Make five exact predictions in a row.','unlocked':True,'progress':5,'target':5},{'id':'quick-thinker','name':'Quick Thinker','description':'Make 50 scored predictions.','unlocked':False,'progress':7,'target':50}]}
   elif path.endswith('/api/me/stats'):data={'totalPoints':70,'scoredPredictions':7,'exactAccuracy':100,'bestMatchRank':1,'matchesPlayed':4,'voidPredictions':1}
   else:return r.continue_()
   r.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  page.route('**/api/**',route);page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle');page.get_by_role('button',name='Sign in',exact=True).first.click();d=page.get_by_role('dialog');d.get_by_label('Email address').fill('fan@example.invalid');d.get_by_label('Password',exact=True).fill('password');d.get_by_role('button',name='Sign in',exact=True).click();page.get_by_role('button',name='Open account').click();page.get_by_role('heading',name='Your achievements').wait_for();page.get_by_text('Unable to load achievements.',exact=False).wait_for();fail[0]=False;page.locator('.achievements').get_by_role('button',name='Retry',exact=True).click();page.get_by_text('Current exact streak').wait_for();page.get_by_role('heading',name='On Fire').wait_for();assert page.get_by_label('On Fire progress').get_attribute('value')=='5';assert page.get_by_label('Quick Thinker progress').get_attribute('value')=='7';assert page.get_by_text('Virtual achievements only.',exact=False).count()==1;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.get_by_role('button',name='Sign out',exact=True).click();assert page.get_by_role('heading',name='Your achievements').count()==0;assert not errors,errors;print(f'{width}px: private achievement loading, retry, progress and sign-out passed (mocked API)');page.close()
 browser.close()
