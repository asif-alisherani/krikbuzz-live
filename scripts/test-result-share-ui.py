"""Completed-match result-card rendering, copy and PNG download with mocked HTTP."""
from playwright.sync_api import sync_playwright
from PIL import Image
import json
innings=[{'id':'i1','battingTeam':{'id':'a','name':'Jaipur'},'runs':25,'wickets':2,'overs':'2.0'},{'id':'i2','battingTeam':{'id':'b','name':'Mumbai'},'runs':20,'wickets':3,'overs':'2.0'}]
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,1440):
  page=browser.new_page(viewport={'width':width,'height':850});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  def route(r):
   u=r.request.url
   if '/history?limit=20' in u:data={'matches':[{'matchNumber':1,'status':'COMPLETED','completedAt':'2026-12-20T12:00:00Z','result':'TEAM_A_WIN','resultText':'Jaipur won by 5 runs','winnerTeamId':'a','innings':[]}],'nextCursor':None}
   elif '/history/1/scorecard' in u:data={'cycle':{'number':1,'status':'COMPLETED','result':'TEAM_A_WIN','resultText':'Jaipur won by 5 runs','winnerTeamId':'a','oversLimit':5,'fixture':None},'innings':innings,'predictions':[{'secret':'private-should-not-share'}]}
   elif '/history/teams' in u:data={'teams':[]}
   else:return r.continue_()
   r.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  page.route('**/api/matches/demo/history**',route);page.add_init_script("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedResult=text}},configurable:true});")
  page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle')
  if width<=760:page.get_by_role('button',name='Open menu').click();nav=page.get_by_role('dialog',name='Navigation menu')
  else:nav=page.get_by_role('navigation',name='Main navigation')
  nav.get_by_role('button',name='Match history').click();page.get_by_role('button',name='View match').click();page.get_by_role('heading',name='Share this result').wait_for();page.get_by_role('button',name='Copy result').click();page.get_by_text('Result copied.').wait_for();copied=page.evaluate('window.copiedResult');assert 'Jaipur: 25/2' in copied and 'private-should-not-share' not in copied
  button=page.get_by_role('button',name='Download PNG');button.wait_for();page.wait_for_function("() => ![...document.querySelectorAll('button')].find(x=>x.textContent==='Download PNG').disabled")
  with page.expect_download() as d:button.click()
  download=d.value;assert download.suggested_filename=='krikbuzz-match-1.png';image=Image.open(download.path());assert image.format=='PNG' and image.size==(1200,630);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors;print(f'{width}px: public result card, copy and PNG download passed (mocked scorecard)');page.close()
 browser.close()
