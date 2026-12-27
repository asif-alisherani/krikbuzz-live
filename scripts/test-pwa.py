"""Run after npm run build and node scripts/pwa-test-server.mjs (local-only)."""
from playwright.sync_api import sync_playwright
import re

with sync_playwright() as p:
    browser = p.chromium.launch(args=['--no-sandbox'])
    context = browser.new_context(viewport={'width': 375, 'height': 800})
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:4173', wait_until='networkidle')
    page.evaluate('navigator.serviceWorker.ready')
    page.reload(wait_until='networkidle')
    assert page.evaluate('!!navigator.serviceWorker.controller')
    assert page.evaluate("fetch('/api/me/stats',{headers:{Authorization:'Bearer pwa-test-token'}}).then(r=>r.json()).then(x=>x.totalPoints)") == 123
    assert page.evaluate("fetch('/api/admin/overview',{headers:{Authorization:'Bearer pwa-admin-token'}}).then(r=>r.json()).then(x=>x.databaseBytes)") == 1024
    assert page.evaluate("fetch('/api/avatars/11111111-1111-4111-8111-111111111112').then(r=>r.ok)")
    assert page.evaluate("fetch('/api/me/predictions',{headers:{Authorization:'Bearer pwa-test-token'}}).then(r=>r.json()).then(x=>x.predictions[0].id)") == 'private-test'
    assert page.evaluate("fetch('/api/me/achievements',{headers:{Authorization:'Bearer pwa-test-token'}}).then(r=>r.json()).then(x=>x.streak.current)") == 2
    assert page.evaluate("fetch('/api/me/favorites',{headers:{Authorization:'Bearer pwa-test-token'}}).then(r=>r.json()).then(x=>x.teams[0].id)") == 'private-team'
    assert page.evaluate("fetch('/api/matches/demo/history/1/summary').then(r=>r.json()).then(x=>x.source)") == 'FACTUAL'
    assert page.evaluate("fetch('/api/matches/demo/poll/me?cycle=1',{headers:{Authorization:'Bearer pwa-test-token'}}).then(r=>r.json()).then(x=>x.choice)") == 'TIE'
    assert page.evaluate("fetch('/api/matches/demo/poll?cycle=1').then(r=>r.ok)")
    assert page.evaluate("fetch('/api/matches/demo/reactions/me?cycle=1',{headers:{Authorization:'Bearer pwa-test-token'}}).then(r=>r.json()).then(x=>x.reaction)") == 'CHEER'
    assert page.evaluate("fetch('/api/matches/demo/reactions?cycle=1').then(r=>r.ok)")
    assert page.evaluate("fetch('/api/profiles/teams').then(r=>r.json()).then(x=>x.teams[0].name)") == 'Test team'
    assert page.evaluate("fetch('/api/leaderboards/weekly').then(r=>r.ok)")
    assert page.evaluate("fetch('/api/matches/demo/win-probability').then(r=>r.ok)")
    assert page.evaluate("fetch('/api/matches/demo?cache-probe=1').then(r=>r.ok)")
    page.get_by_role('button', name=re.compile('View match')).click()
    page.get_by_text('At the crease').wait_for()
    page.wait_for_timeout(500)
    context.set_offline(True)
    assert page.evaluate("fetch('/api/me/predictions',{headers:{Authorization:'Bearer pwa-test-token'}}).then(()=>false).catch(()=>true)")
    assert page.evaluate("fetch('/api/me/achievements',{headers:{Authorization:'Bearer pwa-test-token'}}).then(()=>false).catch(()=>true)")
    assert page.evaluate("fetch('/api/me/favorites',{headers:{Authorization:'Bearer pwa-test-token'}}).then(()=>false).catch(()=>true)")
    assert page.evaluate("fetch('/api/matches/demo/history/1/summary').then(()=>false).catch(()=>true)")
    assert page.evaluate("fetch('/api/matches/demo/poll/me?cycle=1',{headers:{Authorization:'Bearer pwa-test-token'}}).then(()=>false).catch(()=>true)")
    assert page.evaluate("fetch('/api/matches/demo/poll?cycle=1').then(()=>false).catch(()=>true)")
    assert page.evaluate("fetch('/api/matches/demo/reactions/me?cycle=1',{headers:{Authorization:'Bearer pwa-test-token'}}).then(()=>false).catch(()=>true)")
    assert page.evaluate("fetch('/api/matches/demo/reactions?cycle=1').then(()=>false).catch(()=>true)")
    assert page.evaluate("fetch('/api/profiles/teams').then(()=>false).catch(()=>true)")
    assert page.evaluate("fetch('/api/leaderboards/weekly').then(()=>false).catch(()=>true)")
    assert page.evaluate("fetch('/api/matches/demo/win-probability').then(()=>false).catch(()=>true)")
    assert page.evaluate("fetch('/api/matches/demo?cache-probe=1').then(()=>false).catch(()=>true)")
    assert page.evaluate("fetch('/api/matches/demo',{headers:{Authorization:'Bearer not-cached'}}).then(()=>false).catch(()=>true)")
    page.reload(wait_until='domcontentloaded')
    page.get_by_text('Offline: showing a saved match snapshot.', exact=False).wait_for()
    page.get_by_label('Simulated match ticker').get_by_text('Saved snapshot').wait_for()
    assert page.get_by_label('Simulated match ticker').get_by_text('Live simulation').count() == 0
    page.get_by_role('button', name=re.compile('View match')).click()
    page.get_by_text('Offline saved scorecard', exact=False).wait_for()
    page.get_by_role('button', name='Scorecard', exact=True).click()
    page.get_by_text('Bowling', exact=True).wait_for()
    assert page.evaluate('document.documentElement.scrollWidth - innerWidth') == 0
    cached = page.evaluate('''async () => {
      const c = await caches.open('krikbuzz-public-scorecard-v1');
      return (await c.keys()).map(r=>new URL(r.url).pathname);
    }''')
    all_cached = page.evaluate("async () => (await Promise.all((await caches.keys()).map(async k => (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname)))).flat()")
    assert '/api/me/stats' not in all_cached
    assert '/api/me/predictions' not in all_cached
    assert '/api/me/achievements' not in all_cached
    assert '/api/me/favorites' not in all_cached
    assert '/api/matches/demo/history/1/summary' not in all_cached
    assert '/api/matches/demo/poll' not in all_cached
    assert '/api/matches/demo/poll/me' not in all_cached
    assert '/api/matches/demo/reactions' not in all_cached
    assert '/api/matches/demo/reactions/me' not in all_cached
    assert '/api/profiles/teams' not in all_cached
    assert '/api/leaderboards/weekly' not in all_cached
    assert '/api/matches/demo/win-probability' not in all_cached
    assert '/api/admin/overview' not in all_cached
    assert not any(x.startswith('/api/avatars/') for x in all_cached)
    assert '/api/matches/demo/scorecard' in cached
    assert all(x in ('/api/matches','/api/matches/demo','/api/matches/demo/scorecard') for x in cached)
    assert not errors, errors
    print('Offline scorecard, cache allowlist, uncached mocked admin/private stats/public avatar and mobile layout passed.')
    browser.close()
