"""Hindi role/keyboard accessibility smoke; HTTP is mocked, no screen-reader software involved."""
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse
import json, os
team='33333333-3333-4333-8333-333333333333'
team_profile={'id':team,'name':'Alpha','shortName':'ALP','city':'Jaipur','description':'Fictional team.','active':True,'fictional':True}
player={'id':'p1','name':'Roster Player','role':'BATTER','jerseyNumber':7,'battingStyle':'RIGHT_HANDED','bowlingStyle':'RIGHT_ARM_FAST','active':True}
with sync_playwright() as p:
 engine=os.getenv('BROWSER','chromium'); browser=getattr(p,engine).launch(**({'args':['--no-sandbox']} if engine=='chromium' else {}))
 for width in (375,1280):
  page=browser.new_page(viewport={'width':width,'height':850});page.set_default_timeout(7000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  def api(route):
   path=urlparse(route.request.url).path
   if path=='/api/auth/login' and route.request.post_data_json.get('password')=='badpass':return route.fulfill(status=401,json={'error':{'message':'Invalid email or password.'}})
   if path=='/api/auth/login':data={'token':'admin-token','user':{'id':'admin-1','name':'Admin','email':'admin@example.invalid','role':'ADMIN'}}
   elif path=='/api/matches':data={'matches':[{'id':'demo','status':'LIVE','seq':0,'oversLimit':5,'teamA':{'name':'Alpha','short_name':'A'},'teamB':{'name':'Beta','short_name':'B'}}]}
   elif path=='/api/matches/demo':data={'id':'demo','status':'LIVE','seq':0,'cycle':{'number':1,'rotationMode':'LEGACY'},'teamA':{'name':'Alpha','shortName':'A'},'teamB':{'name':'Beta','shortName':'B'},'score':{'innings':1,'runs':1,'wickets':0,'legalBalls':1}}
   elif path=='/api/admin/status':data={'simulator':{'running':True},'match':{'lastSeq':0,'lastBallAt':None},'queues':{'pendingBallEvents':0,'pendingAiJobs':0,'failedAiJobs':0},'redis':'connected'}
   elif path=='/api/admin/overview':data={'fixture':{'cycle':1,'innings':1,'rotationMode':'ROTATED','details':{'venue':'Arena','pitch':'BALANCED','toss_decision':'BAT'},'teams':[{'team_name_snapshot':'Alpha'},{'team_name_snapshot':'Beta'}]},'teams':[{'id':team,'name':'Alpha','active':True,'fictional':True,'activePlayers':18,'playerCount':18}],'teamsTruncated':False,'queues':[],'provider':{'configured':True,'status':'CONFIGURED_UNVERIFIED'},'databaseBytes':1048576,'recentMatches':[]}
   elif path==f'/api/admin/teams/{team}/players':data={'team':{'name':'Alpha'},'players':[{'id':'p1','name':'Roster Player','role':'BATTER','active':True,'battingSkill':70,'bowlingSkill':65}],'truncated':False}
   elif path=='/api/matches/demo/leaderboard':data={'cycle':1,'leaderboard':[]}
   elif path=='/api/push/config':data={'enabled':False,'publicKey':None}
   elif path=='/api/profiles/teams':data={'teams':[team_profile],'nextCursor':None}
   elif path==f'/api/profiles/teams/{team}':data={'team':team_profile,'stats':{'matches':1,'won':1,'lost':0,'tied':0},'players':[player],'rosterTruncated':False}
   elif path=='/api/profiles/players/p1':data={'player':player,'currentTeam':team_profile,'stats':{'matches':1,'runs':5,'ballsFaced':4,'strikeRate':125,'wickets':0,'ballsBowled':0,'runsConceded':0,'economy':None,'highestRecorded':5},'recent':[]}
   elif path=='/api/matches/demo/chat':data={'messages':[{'id':'chat1','user':{'name':'Fan'},'createdAt':'2026-12-20T12:00:00Z','text':'Hello original message'}]}
   elif path=='/api/matches/demo/history/teams':data={'teams':[]}
   elif path=='/api/matches/demo/history':data={'matches':[],'nextCursor':None}
   elif path=='/api/matches/demo/commentary':data={'commentary':[]}
   else:return route.fulfill(status=404,json={'error':{'message':'Match not found.'}})
   route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  page.route('**/api/**',api);page.add_init_script("""class FakeSocket{constructor(){this.readyState=1;setTimeout(()=>this.onmessage?.({data:JSON.stringify({type:'ready',lastSeq:0})}),20)}send(){}close(){this.readyState=3}}window.WebSocket=FakeSocket;""")
  page.goto('http://localhost:5173',wait_until='domcontentloaded')
  # Language selection is reachable by keyboard and exposes an accessible name.
  page.get_by_role('button',name='English',exact=True).wait_for();page.keyboard.press('Tab');assert page.evaluate("document.activeElement.textContent")=='English'
  page.keyboard.press('Tab');assert page.evaluate("document.activeElement.textContent")=='हिन्दी';page.keyboard.press('Enter')
  assert page.locator('html').get_attribute('lang')=='hi'
  # Real browser constraint-validation messages, including preserving app-owned errors.
  values=page.evaluate("""() => {
    const email=document.createElement('input'); email.type='email'; email.required=true; document.body.append(email);
    email.checkValidity(); const required=email.validationMessage;
    email.value='bad-email'; email.dispatchEvent(new Event('input',{bubbles:true})); email.checkValidity(); const invalidEmail=email.validationMessage;
    email.value='fan@example.invalid'; email.dispatchEvent(new Event('input',{bubbles:true})); const valid=email.checkValidity();
    email.setCustomValidity('Application-owned error'); email.checkValidity(); const custom=email.validationMessage;
    email.setCustomValidity('');email.value='';email.checkValidity();email.setCustomValidity('Later app error');email.dispatchEvent(new Event('input',{bubbles:true}));const laterCustom=email.validationMessage; email.remove(); const number=document.createElement('input');number.type='number';number.min='1';number.value='0';document.body.append(number);number.checkValidity();const range=number.validationMessage;number.remove();
    return {required,invalidEmail,valid,custom,laterCustom,range};
  }""");assert values=={'required':'कृपया यह फ़ील्ड भरें।','invalidEmail':'कृपया मान्य ईमेल पता दर्ज करें।','valid':True,'custom':'Application-owned error','laterCustom':'Later app error','range':'मान 1 या उससे अधिक होना चाहिए।'},values
  result=page.evaluate("""() => {const f=document.createElement('form'),e=document.createElement('input');e.required=true;f.append(e);document.body.append(f);let submitted=false;f.addEventListener('submit',event=>{event.preventDefault();submitted=true});f.requestSubmit();const blocked=!submitted, message=e.validationMessage;e.value='ok';e.dispatchEvent(new Event('change',{bubbles:true}));f.requestSubmit();const accepted=submitted;f.remove();return {blocked,message,accepted}}""")
  assert result=={'blocked':True,'message':'कृपया यह फ़ील्ड भरें।','accepted':True},result
  # Language change removes only our custom validity, restoring the browser's English message.
  page.evaluate("""() => {const e=document.createElement('input');e.id='test-language-validity';e.required=true;document.body.append(e);e.checkValidity()}""")
  page.get_by_label('Language / भाषा').select_option('en');page.wait_for_function("document.documentElement.lang==='en'")
  assert page.locator('#test-language-validity').evaluate("e=>!e.validity.customError && e.validationMessage !== 'कृपया यह फ़ील्ड भरें।'")
  page.get_by_label('Language / भाषा').select_option('hi');page.wait_for_function("document.documentElement.lang==='hi'");page.locator('#test-language-validity').evaluate('e=>e.remove()')
  # Sign-in dialog exposes Hindi labels and returns focus on escape.
  if width<761: page.get_by_role('button',name='खाता',exact=True).last.click();open_signin=page.get_by_role('button',name='साइन इन करें या खाता बनाएँ')
  else: open_signin=page.get_by_role('button',name='साइन इन करें',exact=True).first
  open_signin.focus();page.keyboard.press('Enter');d=page.get_by_role('dialog');d.get_by_label('ईमेल पता').wait_for();assert d.get_by_label('ईमेल पता').evaluate('e=>document.activeElement===e');page.keyboard.press('Escape');d.wait_for(state='hidden');assert open_signin.evaluate('e=>document.activeElement===e')
  open_signin.click();d=page.get_by_role('dialog');d.get_by_label('ईमेल पता').fill('admin@example.invalid');d.get_by_label('पासवर्ड',exact=True).fill('badpass');d.get_by_role('button',name='साइन इन करें',exact=True).click();d.get_by_role('alert').get_by_text('ईमेल या पासवर्ड गलत है।').wait_for();d.get_by_label('पासवर्ड',exact=True).fill('password');d.get_by_role('button',name='साइन इन करें',exact=True).click();page.get_by_role('button',name='खाता खोलें').wait_for()
  def nav_click(name):
   if width<761:
    button=page.get_by_role('button',name='मेनू खोलें');button.focus();page.keyboard.press('Enter');menu=page.get_by_role('dialog',name='नेविगेशन मेनू');menu.get_by_role('button',name=name,exact=True).click();menu.wait_for(state='hidden')
   else:page.get_by_role('navigation',name='मुख्य नेविगेशन').get_by_role('button',name=name,exact=True).click()
  nav_click('प्रशासक');page.get_by_role('heading',name='संचालन',exact=True).wait_for();page.get_by_text('कॉन्फ़िगर किया गया · सत्यापित नहीं').wait_for();page.get_by_label('टीम दल').select_option(team);page.get_by_text('Roster Player',exact=False).wait_for()
  # Visit top-level screens by accessible navigation names.
  for name,heading in [('अनुमान','अनुमान'),('लीडरबोर्ड','प्रशंसकों की रैंकिंग'),('चैट','प्रशंसक चैट'),('सूचनाएँ','सूचनाएँ और ऐप'),('मैच इतिहास','मैच इतिहास'),('टीम और खिलाड़ी','टीमें और खिलाड़ी'),('मेरे अनुमान','मेरे अनुमान'),('मैच से पूछें','मैच से पूछें'),('कमेंट्री','कमेंट्री'),('खाता','खाता')]:
   nav_click(name);page.get_by_role('heading',name=heading,exact=True).first.wait_for()
   if name=='चैट':
    page.get_by_text('Hello original message',exact=True).wait_for();page.get_by_text('प्रशंसकों के संदेश मूल भाषा में दिखते हैं; उनका स्वचालित अनुवाद नहीं होता।').wait_for()
   if name=='टीम और खिलाड़ी':
    page.get_by_role('button',name='Alpha',exact=False).click();page.get_by_role('heading',name='Alpha').wait_for();page.get_by_role('button',name='Roster Player',exact=False).click();page.get_by_role('heading',name='Roster Player').wait_for();page.get_by_text('दाएँ हाथ से बल्लेबाज़ी',exact=False).wait_for()

  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors
  page.close();print(f'{width}px: Hindi admin, keyboard focus, accessible names and navigation passed (mocked APIs)')
 browser.close()
