"""Bilingual selector persistence and honest partial Hindi fallback, in local Chromium."""
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 for width in (320,1440):
  page=browser.new_page(viewport={'width':width,'height':850});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto('http://localhost:5173',wait_until='networkidle');page.get_by_role('button',name='English',exact=True).click();select=page.get_by_label('Language / भाषा');assert select.input_value()=='en';select.select_option('hi');page.get_by_text('हिन्दी अनुवाद अभी आंशिक है',exact=False).wait_for();assert page.evaluate("localStorage.getItem('krikbuzz-language')")=='hi';page.reload(wait_until='networkidle');assert page.get_by_label('Language / भाषा').input_value()=='hi';assert page.locator('nav[aria-label="मुख्य नेविगेशन"] button[lang="hi"]').count()>=1;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.get_by_label('Language / भाषा').select_option('en');assert page.evaluate("localStorage.getItem('krikbuzz-language')")=='en';assert not errors,errors;page.close();print(f'{width}px: selection, persistence and partial fallback passed')
 browser.close()
