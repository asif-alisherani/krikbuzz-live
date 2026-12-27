"""Responsive team/player profile navigation using mocked public API responses."""
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse,parse_qs
import json
team={'id':'a','name':'Jaipur Royals','shortName':'JAI','city':'Jaipur','description':'Fictional team.','active':True,'fictional':True}
other={'id':'b','name':'Mumbai Mavericks','shortName':'MUM','city':'Mumbai','active':True,'fictional':True}
player={'id':'p1','name':'Aarav Rathore','role':'ALL_ROUNDER','jerseyNumber':18,'battingStyle':'RIGHT_HANDED','bowlingStyle':'SPIN','active':True}
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,768,1440):
  page=browser.new_page(viewport={'width':width,'height':850});errors=[];calls=[];page.on('pageerror',lambda e:errors.append(str(e)))
  def api(r):
   u=urlparse(r.request.url);q=parse_qs(u.query);calls.append((u.path,q))
   if u.path=='/api/profiles/teams':data={'teams':[other] if q.get('cursor') else [team],'nextCursor':None if q.get('cursor') else 'next-page'}
   elif u.path=='/api/profiles/teams/a':data={'team':team,'stats':{'matches':4,'won':2,'lost':1,'tied':1},'players':[player],'rosterTruncated':False}
   elif u.path=='/api/profiles/players/p1':data={'player':player,'currentTeam':team,'stats':{'matches':4,'runs':64,'ballsFaced':40,'strikeRate':160,'wickets':3,'ballsBowled':30,'runsConceded':35,'economy':7,'highestRecorded':29},'recent':[{'matchId':'demo','matchNumber':9,'completedAt':'2026-12-20T12:00:00Z','resultText':'Jaipur won','runs':29,'wickets':1}]}
   else:return r.fulfill(status=404,json={'error':{'message':'Not found'}})
   r.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  page.route('**/api/profiles/**',api);page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle')
  if width<=760:page.get_by_role('button',name='Open menu').click();nav=page.get_by_role('dialog',name='Navigation menu')
  else:nav=page.get_by_role('navigation',name='Main navigation')
  nav.get_by_role('button',name='Teams & players').click();page.get_by_role('heading',name='Teams & players').wait_for();page.get_by_role('button',name='Load more teams').click();page.get_by_text('Mumbai Mavericks').wait_for();assert any(q.get('cursor')==['next-page'] for path,q in calls if path=='/api/profiles/teams')
  page.get_by_role('button',name='Jaipur Royals',exact=False).click();page.get_by_role('heading',name='Jaipur Royals').wait_for();page.get_by_text('Current active squad').wait_for();page.get_by_role('button',name='Aarav Rathore',exact=False).click();page.get_by_role('heading',name='Aarav Rathore').wait_for();page.get_by_text('160.00').wait_for();page.get_by_text('Jaipur won',exact=False).wait_for();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.get_by_role('button',name='Go back').click();page.get_by_role('heading',name='Jaipur Royals').wait_for();page.get_by_role('button',name='Go back').click();page.get_by_role('heading',name='Teams & players').wait_for();assert not errors,errors;print(f'{width}px: team list, pagination, profile, recent form and back navigation passed (mocked APIs)');page.close()
 browser.close()
