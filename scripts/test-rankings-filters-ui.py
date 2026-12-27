"""Mocked browser checks for leaderboard periods and archive filters."""
from playwright.sync_api import sync_playwright
import json
from urllib.parse import urlparse,parse_qs
seen=[]
def route_handler(route):
 url=route.request.url; path=urlparse(url).path; q=parse_qs(urlparse(url).query);seen.append((path,q))
 if path=='/api/leaderboards/weekly' or path=='/api/leaderboards/lifetime': data={'leaderboard':[{'rank':1,'user':{'id':'u1','name':'Weekly Fan'},'points':10,'correctPredictions':1}],'nextCursor':None}
 elif path=='/api/matches/demo/history/teams':data={'teams':[{'id':'11111111-1111-4111-8111-111111111111','name':'Jaipur','shortName':'JAI'}]}
 elif path=='/api/matches/demo/history':data={'matches':[],'nextCursor':None}
 else:return route.continue_()
 route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,1440):
  page=browser.new_page(viewport={'width':width,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.route('**/api/**',route_handler);page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle')
  def nav():
   if width<=760:page.get_by_role('button',name='Open menu').click();return page.get_by_role('dialog',name='Navigation menu')
   return page.get_by_role('navigation',name='Main navigation')
  nav().get_by_role('button',name='Leaderboard').click();page.get_by_role('button',name='This week').click();page.get_by_text('Weekly Fan').wait_for();page.get_by_role('button',name='Lifetime',exact=True).click();page.wait_for_timeout(300);assert any(path=='/api/leaderboards/lifetime' for path,q in seen)
  nav().get_by_role('button',name='Match history').click();page.get_by_label('Filter by team').select_option(label='Jaipur');page.get_by_label('From (UTC)').fill('2026-01-01');page.get_by_label('To (UTC)').fill('2026-12-31');page.get_by_role('button',name='Apply',exact=True).click();page.wait_for_timeout(300);assert any(path.endswith('/history') and q.get('from')==['2026-01-01'] and q.get('team') for path,q in seen)
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors;print(f'{width}px: leaderboard periods and archive filters passed (mocked APIs)');page.close()
 browser.close()
