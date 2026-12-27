"""UI regression test with an HTTP snapshot and fake WebSocket; run with Vite on :5173."""
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    page = b.new_page(viewport={'width': 375, 'height': 800})
    state = {'seq': 0, 'runs': 17, 'innings': 1, 'balls': 29, 'teamA': {'name':'India','shortName':'IND'}, 'teamB': {'name':'Australia','shortName':'AUS'}, 'cycle': {'number':1,'rotationMode':'LEGACY'}}
    def api(route):
        path = route.request.url.split('?')[0]
        if path.endswith('/api/matches'):
            body={'matches':[{'id':'demo','status':'LIVE','seq':0,'oversLimit':5,'teamA':{'name':'India','short_name':'IND'},'teamB':{'name':'Australia','short_name':'AUS'}}]}
        elif path.endswith('/api/matches/demo'):
            body={'id':'demo','status':'LIVE','seq':state['seq'],'cycle':state['cycle'],'teamA':state['teamA'],'teamB':state['teamB'],'score':{'innings':state['innings'],'runs':state['runs'],'wickets':0,'legalBalls':state['balls']}}
        else:
            return route.fulfill(status=404,json={})
        route.fulfill(status=200,json=body)
    page.route('**/api/**',api)
    page.add_init_script('''class FakeSocket {
      constructor(){this.readyState=1;window.testSocket=this;setTimeout(()=>this.onmessage?.({data:JSON.stringify({type:'ready',lastSeq:0})}),40)}
      send(){} close(){this.readyState=3;this.onclose?.()} }
      window.WebSocket=FakeSocket;window.pushBall=(x)=>window.testSocket.onmessage({data:JSON.stringify(x)});
      const originalFetch=window.fetch;window.fetch=async (...args)=>{const r=await originalFetch(...args);if(window.delaySnapshot && String(args[0]).endsWith('/api/matches/demo')){window.delaySnapshot=false;await new Promise(resolve=>window.releaseSnapshot=resolve)}return r};''')
    page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle')
    page.get_by_text('17/0',exact=True).wait_for()
    page.get_by_text('● Live connection').wait_for()
    # The committed ball belongs to the old innings, while the snapshot has already
    # advanced atomically to the next innings with the same durable sequence.
    state.update(seq=1,runs=0,innings=2,balls=0)
    page.evaluate("pushBall({type:'ball',seq:1,innings:1,score:{runs:18,wickets:0,legalBalls:30,inningsComplete:true}})")
    page.get_by_text('0/0',exact=True).wait_for(timeout=5000)
    # An ordinary next ball updates the newly opened innings normally.
    page.evaluate("pushBall({type:'ball',seq:2,innings:2,score:{runs:4,wickets:0,legalBalls:1,inningsComplete:false}})")
    page.get_by_text('4/0',exact=True).wait_for(timeout=5000)
    # A delayed boundary snapshot must not overwrite a later ball.
    state.update(seq=3,runs=0,innings=3,balls=0,teamA={'name':'Jaipur Royals','shortName':'JPR'},teamB={'name':'Mumbai Mavericks','shortName':'MUM'},cycle={'number':2,'rotationMode':'FALLBACK_REUSE'})
    page.evaluate('window.delaySnapshot=true')
    page.evaluate("pushBall({type:'ball',seq:3,innings:2,score:{runs:5,wickets:0,legalBalls:2,inningsComplete:true}})")
    page.wait_for_function('typeof window.releaseSnapshot === "function"')
    page.get_by_text('Updating…').wait_for(timeout=5000)
    page.evaluate("pushBall({type:'ball',seq:4,innings:3,score:{runs:6,wickets:0,legalBalls:1,inningsComplete:false}})")
    page.get_by_text('6/0',exact=True).wait_for(timeout=5000)
    page.evaluate('window.releaseSnapshot()')
    page.wait_for_timeout(150)
    assert page.get_by_text('6/0',exact=True).is_visible()
    # A snapshot may be ahead of replay; its equal-sequence ball must not replace
    # the current-innings snapshot with the completed innings' final score.
    state.update(seq=6,runs=0,innings=5,balls=0)
    page.evaluate("pushBall({type:'ball',seq:5,innings:3,score:{runs:7,wickets:0,legalBalls:2,inningsComplete:true}})")
    page.get_by_text('0/0',exact=True).wait_for(timeout=5000)
    page.get_by_text('Jaipur Royals',exact=True).wait_for(timeout=5000)
    page.get_by_text('Mumbai Mavericks',exact=True).wait_for(timeout=5000)
    page.get_by_text('Team rotation unavailable; the previous teams and lineups are being reused.').wait_for(timeout=5000)
    page.evaluate("pushBall({type:'ball',seq:6,innings:4,score:{runs:8,wickets:0,legalBalls:1,inningsComplete:true}})")
    page.wait_for_timeout(150)
    assert page.get_by_text('0/0',exact=True).is_visible()
    # A replayed lifecycle event is presented once and may be dismissed.
    state.update(seq=7,runs=0,innings=5,balls=0)
    page.evaluate("pushBall({type:'ball',seq:7,innings:4,score:{runs:8,wickets:0,legalBalls:2,inningsComplete:true},lifecycle:[{type:'MATCH_COMPLETED',cycle:2,resultText:'Match tied',eventId:'7:1',afterSeq:7}]})")
    page.get_by_role('heading',name='Match tied').wait_for(timeout=5000)
    page.get_by_role('button',name='Dismiss match result').click()
    assert page.get_by_role('heading',name='Match tied').count()==0
    page.evaluate("pushBall({type:'ball',seq:7,innings:4,score:{runs:8,wickets:0,legalBalls:2,inningsComplete:true},lifecycle:[{type:'MATCH_COMPLETED',cycle:2,resultText:'Match tied'}]})")
    page.wait_for_timeout(100)
    assert page.get_by_role('heading',name='Match tied').count()==0
    page.evaluate("pushBall({type:'ball',seq:8,innings:5,score:{runs:1,wickets:0,legalBalls:1,inningsComplete:false},lifecycle:[{type:'MATCH_COMPLETED',cycle:2,resultText:'Match tied'}]})")
    page.get_by_role('button',name='View result').click()
    page.get_by_role('heading',name='Match #2').wait_for(timeout=5000)
    assert not page.get_by_role('button',name='Dismiss match result').count()
    print('Transition, delayed snapshot, replay-ahead scoreboard and result notice/dismiss/navigation regressions passed.')
    b.close()
