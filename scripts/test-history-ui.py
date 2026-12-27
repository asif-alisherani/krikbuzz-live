"""Browser checks for archive navigation with deterministic mocked archive data."""
from playwright.sync_api import sync_playwright
import json

innings={'id':'i1','inningsNo':1,'ordinal':1,'battingTeam':{'name':'Jaipur'},'bowlingTeam':{'name':'Mumbai'},'runs':18,'wickets':1,'overs':'1.0','batting':[{'id':'p1','name':'Test Batter','runs':18,'balls':6,'fours':3,'sixes':0,'dismissal':None}],'bowling':[],'extras':{'total':0,'wides':0,'noBalls':0},'yetToBat':[]}
def route_handler(route):
    url=route.request.url
    if url.endswith('/history?limit=20'): data={'matches':[{'matchNumber':1,'status':'COMPLETED','completedAt':'2026-12-20T12:00:00Z','result':'TIE','winnerTeamId':None,'innings':[{'inningsNo':1,'team':{'id':'t1','name':'Jaipur'},'runs':18,'wickets':1,'overs':'1.0'}]}],'nextCursor':None}
    elif url.endswith('/history/1/scorecard'): data={'cycle':{'number':1,'result':'TIE','oversLimit':5},'innings':[innings]}
    elif url.endswith('/history/1/leaderboard'): data={'leaderboard':[{'rank':1,'user':{'id':'u1','name':'Test Fan'},'points':10}]}
    elif url.endswith('/history/1/commentary'): data={'commentary':[{'seq':1,'inningsNo':1,'over':1,'ball':1,'legal':True,'batRuns':4,'extras':0,'wicket':False,'text':'Four runs.','source':'FALLBACK'}],'nextCursor':None}
    else: return route.continue_()
    route.fulfill(status=200,content_type='application/json',body=json.dumps(data))

with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,768,1440):
  page=browser.new_page(viewport={'width':width,'height':800}); errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.route('**/api/matches/demo/history**',route_handler);page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle')
  if width<=760: page.get_by_role('button',name='Open menu').click();nav=page.get_by_role('dialog',name='Navigation menu')
  else: nav=page.get_by_role('navigation',name='Main navigation')
  nav.get_by_role('button',name='Match history').click();page.get_by_role('heading',name='Match history').wait_for();page.get_by_role('button',name='View match').click();page.get_by_role('heading',name='Match #1').wait_for()
  page.get_by_label('Historical match sections').get_by_role('button',name='Scorecard',exact=True).click();page.get_by_text('Test Batter').wait_for();page.get_by_label('Historical match sections').get_by_role('button',name='Commentary',exact=True).click();page.get_by_text('Four runs.').wait_for();page.get_by_label('Historical match sections').get_by_role('button',name='Leaderboard',exact=True).click();page.get_by_text('Test Fan').wait_for();page.get_by_label('Historical match sections').get_by_role('button',name='Predictions',exact=True).click();page.get_by_text('Sign in with a fan account',exact=False).wait_for();page.get_by_role('button',name='Go back').click();page.get_by_role('heading',name='Match history').wait_for()
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors, errors;print(f'{width}px: history list, detail tabs and back passed (mocked archive)');page.close()
 browser.close()
