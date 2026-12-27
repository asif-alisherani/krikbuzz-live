"""Mocked browser regression for tab-only fan login and non-blocking match transitions."""
import base64,json,time
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
def token():
    payload=base64.urlsafe_b64encode(json.dumps({'exp':int(time.time())+600}).encode()).decode().rstrip('=')
    return 'test.'+payload+'.example'
with sync_playwright() as p:
    browser=p.chromium.launch(args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':375,'height':820})
    page.set_default_timeout(7000)
    user={'id':'fan','role':'FAN','name':'Fan','email':'fan@example.invalid'}
    auth=token()
    calls=[]
    match={'id':'demo','status':'LIVE','cycle':{'number':1},'seq':1,'oversLimit':5,'teamA':{'name':'Jaipur','shortName':'JAI'},'teamB':{'name':'Mumbai','shortName':'MUM'},'score':{'runs':4,'wickets':0,'legalBalls':1,'innings':1}}
    def api(route):
        req=route.request
        path=urlparse(req.url).path
        if path=='/api/auth/login':return route.fulfill(json={'token':auth,'user':user})
        if path=='/api/auth/session':
            calls.append(req.headers.get('authorization'))
            return route.fulfill(json={'user':user})
        if path=='/api/matches':return route.fulfill(json={'matches':[match]})
        if path=='/api/matches/demo':return route.fulfill(json=match)
        route.fulfill(status=404,json={})
    page.route('**/api/**',api)
    page.add_init_script("""localStorage.setItem('krikbuzz-language','en');window.WebSocket=class {constructor(){window.socket=this;setTimeout(()=>this.onmessage?.({data:JSON.stringify({type:'ready'})}),10)}close(){}}""")
    page.goto('http://localhost:5173')
    page.get_by_role('button',name='Sign in',exact=True).first.click()
    dialog=page.get_by_role('dialog')
    dialog.get_by_label('Email address').fill(user['email'])
    dialog.get_by_label('Password',exact=True).fill('test-only')
    dialog.get_by_label('Keep me signed in',exact=False).check()
    dialog.get_by_role('button',name='Sign in',exact=True).click()
    account=page.get_by_role('button',name='Open account')
    account.wait_for()
    page.reload()
    account.wait_for()
    assert calls and all(t=='Bearer '+auth for t in calls)
    assert auth not in page.evaluate('JSON.stringify(localStorage)')
    account.click()
    page.get_by_role('button',name='Sign out',exact=True).click()
    assert not page.evaluate("sessionStorage.getItem('krikbuzz:fan-tab:v1')")
    page.reload()
    page.get_by_role('button',name='Sign in',exact=True).first.wait_for()
    page.locator('.fixture-open').wait_for()
    page.wait_for_timeout(150)
    match.update(seq=2,cycle={'number':2},firstBallInMs=2500,score={'runs':0,'wickets':0,'legalBalls':0,'innings':3})
    page.evaluate("""socket.onmessage({data:JSON.stringify({type:'ball',seq:2,cycle:1,score:{inningsComplete:true},lifecycle:[{type:'MATCH_COMPLETED',cycle:1,resultText:'Match tied'}]})})""")
    page.get_by_text('First ball in about',exact=False).wait_for()
    page.evaluate("""socket.onmessage({data:JSON.stringify({type:'ball',seq:3,cycle:2,innings:3,score:{runs:2,wickets:0,legalBalls:1}})})""")
    page.get_by_text('Match #2 · Live',exact=True).wait_for()
    page.get_by_role('button',name='Dismiss match result').click()
    page.locator('.home-side .quick-action').click()
    page.get_by_role('heading',name='Ask the Match',exact=True,level=1).wait_for()
    browser.close()
    print('Fan tab restore, sign-out, first-ball countdown and Ask navigation passed.')
