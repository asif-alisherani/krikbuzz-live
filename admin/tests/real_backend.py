"""Isolated development-only UI/API/supervisor test. Uses no real provider or push."""
import os,sys,subprocess,tempfile,time,socket,secrets,signal,urllib.parse
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2];url=os.environ.get('TEST_ADMIN_E2E_DATABASE_URL');redis=os.environ.get('TEST_REDIS_URL')
if not url or not redis:print('SKIP: set dedicated TEST_ADMIN_E2E_DATABASE_URL and local TEST_REDIS_URL');sys.exit(0)
u=urllib.parse.urlparse(url);r=urllib.parse.urlparse(redis);name=u.path.lstrip('/');assert u.hostname in ('127.0.0.1','localhost','::1') and (name.startswith('krikbuzz_admin_e2e') or name.startswith('kb_adminb7_'));assert r.hostname in ('127.0.0.1','localhost','::1')
def free_port():
 with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]
def wait_log(file,needle,proc,seconds=60):
 end=time.time()+seconds
 while time.time()<end:
  file.flush();file.seek(0);txt=file.read()
  if needle in txt:return
  if proc.poll() is not None:raise RuntimeError(f'{needle} process exited: {txt}')
  time.sleep(.1)
 raise RuntimeError(f'{needle} timeout: {txt}')
processes=[]
with tempfile.TemporaryDirectory(prefix='kbadmin7-') as directory:
 d=Path(directory);cap=d/'cap';cap.write_text(secrets.token_urlsafe(32));cap.chmod(0o600);sock=d/'supervisor.sock';api_port=free_port();web_port=free_port();email=f'b7-{secrets.token_hex(10)}@example.invalid';password='synthetic-test-password';env={**os.environ,'NODE_ENV':'test','SERVICE_OPERATING_MODE':'development','DATABASE_URL':url,'REDIS_URL':redis,'JWT_SECRET':'isolated-browser-test-secret-over-32-characters','PORT':str(api_port),'ADMIN_PORT':str(web_port),'ADMIN_PROXY_TARGET':f'http://127.0.0.1:{api_port}','SUPERVISOR_ENABLED':'true','SUPERVISOR_CLIENT_ENABLED':'true','SUPERVISOR_LOCAL_SAME_UID_ACK':'true','SUPERVISOR_ALL_WORKERS_COORDINATED_ACK':'true','SUPERVISOR_CAPABILITY_FILE':str(cap),'SUPERVISOR_SOCKET_PATH':str(sock),'SERVICE_HEARTBEAT_PREFIX':'admin-e2e-'+secrets.token_hex(8),'TEST_ADMIN_EMAIL':email,'TEST_ADMIN_PASSWORD':password}
 script="import {PrismaClient} from '@prisma/client';import bcrypt from 'bcryptjs';const db=new PrismaClient();await db.user.create({data:{email_normalized:process.env.TEST_ADMIN_EMAIL,display_name:'Synthetic Admin',password_hash:await bcrypt.hash(process.env.TEST_ADMIN_PASSWORD,4),role:'ADMIN'}});await db.$disconnect()"
 subprocess.run(['node','--input-type=module','-e',script],cwd=root,env=env,check=True,timeout=60)
 def start(args,name):
  log=open(d/f'{name}.log','w+',encoding='utf8');p=subprocess.Popen(args,cwd=root,env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True);processes.append((p,log));return p,log
 try:
  p,l=start(['node','server/src/supervisor/index.js'],'supervisor');wait_log(l,'Local development supervisor ready',p)
  p,l=start(['node','server/src/index.js'],'api');wait_log(l,'API and WebSocket hub listening',p)
  p,l=start(['node','node_modules/vite/bin/vite.js','--config','admin/vite.config.js','admin'],'admin');wait_log(l,'Local:',p)
  with sync_playwright() as playwright:
   browser=playwright.chromium.launch()
   for width in (375,1280):
    page=browser.new_page(viewport={'width':width,'height':850});errors=[];page.on('pageerror',lambda error:errors.append(str(error)));page.goto(f'http://localhost:{web_port}',wait_until='networkidle');page.get_by_label('Email address').focus();page.keyboard.type(email);page.keyboard.press('Tab');page.keyboard.type(password);page.keyboard.press('Tab');page.keyboard.press('Enter');page.get_by_role('heading',name='Worker requests').wait_for();page.get_by_label('Worker',exact=True).select_option('outbox');page.get_by_label('Worker action',exact=True).select_option('start');page.get_by_label('Worker request reason (5–200 characters)',exact=True).fill('Isolated browser test');page.once('dialog',lambda dialog:dialog.accept());page.get_by_role('button',name='Request worker action').focus();page.keyboard.press('Enter');page.get_by_text('outbox · start · SUCCEEDED',exact=False).first.wait_for(timeout=30000);page.get_by_text('CLAIMED · request',exact=False).first.wait_for();page.get_by_text('Check worker request status; health is unknown.',exact=False).wait_for();assert page.evaluate("document.activeElement.getAttribute('role')==='status'");start_status=page.get_by_role('status').first.inner_text();page.get_by_label('Worker',exact=True).select_option('outbox');page.get_by_label('Worker action',exact=True).select_option('stop');page.get_by_label('Worker request reason (5–200 characters)',exact=True).fill('Isolated browser stop');page.once('dialog',lambda dialog:dialog.accept());page.get_by_role('button',name='Request worker action').click();page.wait_for_function('(old) => document.querySelector("[role=status]").textContent !== old && document.querySelector("[role=status]").textContent.includes("Check worker request status")',arg=start_status);page.get_by_text('outbox · stop · SUCCEEDED',exact=False).first.wait_for(timeout=30000);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors;page.get_by_role('button',name='Sign out').click();page.get_by_role('heading',name='Krikbuzz Admin').wait_for();page.close();print(f'{width}px: real keyboard login, dashboard, start/stop, audit and sign-out passed')
   browser.close()
 finally:
  for p,log in reversed(processes):
   if p.poll() is None:
    p.send_signal(signal.SIGTERM)
    try:p.wait(timeout=25)
    except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);p.wait(timeout=5)
   log.close()
