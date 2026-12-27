"""Hindi recorded results, copy and private achievements with mocked HTTP."""
from playwright.sync_api import sync_playwright
import json
innings=[{'id':'i1','battingTeam':{'id':'a','name':'Jaipur'},'runs':25,'wickets':2,'overs':'2.0'},{'id':'i2','battingTeam':{'id':'b','name':'Mumbai'},'runs':20,'wickets':3,'overs':'2.0'}]
for i in innings:
 i.update({'batting':[{'id':'b1','name':'Batter One','runs':5,'balls':4,'fours':0,'sixes':0,'dismissal':None}], 'bowling':[], 'extras':{'total':0,'wides':0,'noBalls':0},'yetToBat':[]})
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':1280,'height':850});page.set_default_timeout(10000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def route(r):
  u=r.request.url;path=u.split('?')[0]
  if path.endswith('/api/matches/demo/ask'):
   assert 'lang=hi' in u and r.request.post_data_json['question']=='अभी स्कोर क्या है?'
   data={'answer':'मौजूदा पारी में Jaipur का स्कोर 0.1 ओवर के बाद 4/0 है।'}
  elif path.endswith('/api/auth/login'):data={'token':'test-token','user':{'id':'fan-1','name':'Fan','email':'fan@example.invalid','role':'FAN'}}
  elif path.endswith('/api/me/achievements'):data={'streak':{'current':2,'best':5},'badges':[{'id':'on-fire','name':'On Fire','description':'Make five exact predictions in a row.','unlocked':True,'progress':5,'target':5}]}
  elif '/history?limit=20' in u:data={'matches':[{'matchNumber':1,'status':'COMPLETED','completedAt':'2026-12-20T12:00:00Z','result':'TEAM_A_WIN','resultText':'Jaipur won by 5 runs','winnerTeamId':'a','innings':[]}],'nextCursor':None}
  elif '/history/1/leaderboard' in u:data={'leaderboard':[{'rank':1,'user':{'id':'u1','name':'Test Fan'},'points':10}]}
  elif '/history/1/highlights' in u:data={'highlights':[],'nextCursor':None}
  elif '/history/1/commentary' in u:data={'commentary':[{'seq':1,'inningsNo':1,'over':1,'ball':1,'legal':True,'batRuns':4,'extras':0,'wicket':False,'text':'Four runs.','source':'FALLBACK'}],'nextCursor':None}
  elif '/history/1/scorecard' in u:data={'cycle':{'number':1,'status':'COMPLETED','result':'TEAM_A_WIN','resultText':'Jaipur won by 5 runs','winnerTeamId':'a','oversLimit':5,'fixture':None},'innings':innings,'predictions':[{'secret':'private-data'}]}
  elif '/history/teams' in u:data={'teams':[]}
  elif '/history/1/summary' in u:
   assert 'lang=hi' in u
   data={'cycle':1,'available':True,'text':'Jaipur ने 2.0 ओवर में 25/2 बनाए।','source':'FACTUAL','aiPending':False}
  else:return r.continue_()
  r.fulfill(status=200,content_type='application/json',body=json.dumps(data))
 page.route('**/api/**',route);page.add_init_script("Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.copiedResult=t}},configurable:true});")
 page.goto('http://localhost:5173',wait_until='networkidle');page.get_by_role('button',name='हिन्दी',exact=True).click()
 nav=page.get_by_role('navigation',name='मुख्य नेविगेशन');nav.get_by_role('button',name='मैच से पूछें').click();page.get_by_placeholder('मैच के बारे में पूछें…').fill('अभी स्कोर क्या है?');page.get_by_role('button',name='सवाल पूछें').click();page.get_by_text('मौजूदा पारी में Jaipur का स्कोर 0.1 ओवर के बाद 4/0 है।').wait_for();nav.get_by_role('button',name='मैच इतिहास').click();page.get_by_text('Jaipur 5 रन से जीती').wait_for();page.get_by_role('button',name='मैच देखें').click()
 page.get_by_role('heading',name='यह परिणाम साझा करें').wait_for();page.get_by_role('button',name='परिणाम कॉपी करें').click();page.get_by_text('परिणाम कॉपी हो गया।').wait_for();copied=page.evaluate('window.copiedResult');assert 'सिम्युलेटेड मैच #1' in copied and 'Jaipur 5 रन से जीती' in copied and 'private-data' not in copied
 page.get_by_label('ऐतिहासिक मैच अनुभाग').get_by_role('button',name='स्कोरकार्ड',exact=True).click();page.get_by_label('बल्लेबाज़ी स्कोरकार्ड').first.wait_for();page.get_by_text('Batter One',exact=False).first.wait_for()
 page.get_by_label('ऐतिहासिक मैच अनुभाग').get_by_role('button',name='लीडरबोर्ड',exact=True).click();page.get_by_text('Test Fan').wait_for()
 page.get_by_label('ऐतिहासिक मैच अनुभाग').get_by_role('button',name='झलकियाँ',exact=True).click();page.get_by_text('कोई विकेट या बाउंड्री दर्ज नहीं हुई।').wait_for()
 page.get_by_label('ऐतिहासिक मैच अनुभाग').get_by_role('button',name='कमेंट्री',exact=True).click();page.get_by_text('Four runs.',exact=False).wait_for();page.get_by_text('मूल कमेंट्री; अनुवाद उपलब्ध नहीं है।').wait_for()
 page.get_by_role('button',name='साइन इन करें',exact=True).first.click();dialog=page.get_by_role('dialog');dialog.get_by_label('ईमेल पता').fill('fan@example.invalid');dialog.get_by_label('पासवर्ड',exact=True).fill('password');dialog.get_by_role('button',name='साइन इन करें',exact=True).click();nav.get_by_role('button',name='खाता').click();page.get_by_role('heading',name='लगातार सटीक').wait_for();page.get_by_text('लगातार पाँच सटीक अनुमान लगाएँ।').wait_for();assert page.get_by_label('लगातार सटीक प्रगति').get_attribute('value')=='5';assert not errors,errors
 browser.close()
print('Hindi match question, recorded result, private-safe sharing, summary request and achievement text passed (mocked HTTP)')
