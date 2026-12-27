"""Responsive/keyboard smoke for the running local Vite + API preview."""
from playwright.sync_api import sync_playwright
import re

with sync_playwright() as p:
    browser=p.chromium.launch(args=['--no-sandbox'])
    for width in (320,375,768,1024,1440):
        context=browser.new_context(viewport={'width':width,'height':850},reduced_motion='reduce')
        page=context.new_page(); errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173',wait_until='networkidle')
        page.get_by_text('● Live connection').wait_for(timeout=10000)
        def no_overflow(label):
            assert page.evaluate('document.documentElement.scrollWidth-innerWidth') == 0, (width,label)
        no_overflow('home')
        assert page.locator('.background svg').evaluate("el=>getComputedStyle(el).animationName") == 'none'
        page.get_by_role('button',name=re.compile('View match')).click()
        page.get_by_text('At the crease').wait_for();no_overflow('match')
        page.get_by_role('button',name='Scorecard',exact=True).click();page.get_by_text('Bowling',exact=True).wait_for();no_overflow('scorecard')
        nav=page.locator('nav[aria-label="Mobile navigation"]' if width<=760 else 'nav[aria-label="Main navigation"]')
        for button,heading in [('Predict','Predict'),('Chat','Fan chat'),('Account','Account')]:
            nav.get_by_role('button',name=button,exact=True).click();page.get_by_role('heading',name=heading,exact=True).wait_for();no_overflow(button)
        page.get_by_role('button',name='Fan leaderboard').click();page.get_by_role('heading',name='The fan standings').wait_for();no_overflow('rankings')
        nav.get_by_role('button',name='Account',exact=True).click();page.get_by_role('button',name='Notifications & offline app').click();page.get_by_role('heading',name='Alerts & app').wait_for();no_overflow('alerts')
        sign_in=page.get_by_role('button',name='Sign in to manage alerts')
        sign_in.focus();page.keyboard.press('Enter');dialog=page.get_by_role('dialog');dialog.wait_for();assert page.get_by_label('Email address').evaluate('el=>document.activeElement===el')
        page.keyboard.press('Escape');dialog.wait_for(state='hidden');page.wait_for_function("document.activeElement.textContent.includes('Sign in to manage alerts')")
        assert not errors,(width,errors)
        print(f'{width}px: home, scorecard, prediction, rankings, chat, alerts, dialog, focus and reduced motion passed')
        context.close()
    browser.close()
