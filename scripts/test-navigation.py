"""Run against the local frontend on port 5173."""
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(args=['--no-sandbox'])
    for width in (320, 768, 1440):
        page = browser.new_page(viewport={'width': width, 'height': 800})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script("if (!localStorage.getItem('krikbuzz-language')) localStorage.setItem('krikbuzz-language','en')");page.goto('http://localhost:5173', wait_until='networkidle')
        back = page.get_by_role('button', name='Go back')
        assert back.is_hidden() and page.locator(".back-button").is_disabled()
        if width <= 760:
            page.get_by_role('button', name='Open menu').click()
            menu = page.get_by_role('dialog', name='Navigation menu')
            menu.wait_for()
            page.keyboard.press('Escape')
            menu.wait_for(state='hidden')
            page.get_by_role('button', name='Open menu').click()
            nav = menu.get_by_role('navigation', name='Sidebar navigation')
        else:
            nav = page.get_by_role('navigation', name='Main navigation')
        nav.get_by_role('button', name='Ask the Match', exact=True).click()
        page.get_by_role('heading', name='Ask the Match', exact=True, level=1).wait_for()
        assert back.is_enabled()
        back.click()
        assert back.is_hidden() and page.locator(".back-button").is_disabled()
        if width <= 760:
            page.get_by_role('button', name='Open menu').click()
        nav.get_by_role('button', name='Leaderboard', exact=True).click()
        page.get_by_role('heading', name='The fan standings').wait_for()
        if width <= 760:
            page.get_by_role('button', name='Open menu').click()
        nav.get_by_role('button', name='Commentary', exact=True).click()
        page.get_by_role('heading', name='Commentary', exact=True).wait_for()
        back.click()
        page.get_by_role('heading', name='The fan standings').wait_for()
        back.click()
        assert back.is_hidden() and page.locator(".back-button").is_disabled()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        print(f'{width}px: menu, Escape, extra screens and back history passed')
        page.close()
    browser.close()
