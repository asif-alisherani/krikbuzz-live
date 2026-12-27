"""Read-only staging smoke check. HTTPS required unless testing localhost explicitly.
Never tests notification delivery, logs in, migrates a database, or changes server state.
"""
import argparse,json,sys,urllib.request,urllib.error
from urllib.parse import urlsplit
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('origin',help='HTTPS origin only, e.g. https://staging.example.org')
p.add_argument('--allow-http-localhost',action='store_true',help='Permit http://localhost for a local dry run only')
a=p.parse_args();u=urlsplit(a.origin)
if u.username or u.password or u.path not in ('','/') or u.query or u.fragment or not u.hostname or not (u.scheme=='https' or (a.allow_http_localhost and u.scheme=='http' and u.hostname in ('localhost','127.0.0.1','::1'))):p.error('Provide an HTTPS origin without path, credentials, query or fragment; localhost HTTP requires the explicit flag.')
origin=f'{u.scheme}://{u.netloc}'
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,req,fp,code,msg,headers,newurl):return None
opener=urllib.request.build_opener(NoRedirect)
checks=[('/','text/html'),('/manifest.webmanifest',''),('/sw.js',''),('/api/ready','application/json'),('/api/matches/demo','application/json'),('/api/leaderboards/weekly?limit=1','application/json')]
failed=False
for path,expected in checks:
 try:
  request=urllib.request.Request(origin+path,headers={'User-Agent':'Krikbuzz-staging-smoke/1.0','Cache-Control':'no-cache'})
  with opener.open(request,timeout=10) as r:
   # Do not silently follow an external redirect or print response bodies.
   final=urlsplit(r.geturl());assert (final.scheme,final.netloc)==(u.scheme,u.netloc),'cross-origin redirect';ct=r.headers.get('Content-Type','');assert r.status==200 and (not expected or expected in ct),f'unexpected status/content type: {r.status} {ct}'
   body=r.read(1048577);assert len(body)<=1048576,'response too large'
   if expected=='application/json':json.loads(body)
   print(f'PASS {path} ({r.status})')
 except (Exception,) as e:
  failed=True;print(f'FAIL {path}: {type(e).__name__}: {e}',file=sys.stderr)
print('Read-only checks only. This does not verify real push, installation, offline behavior, provider health, or uptime.')
sys.exit(1 if failed else 0)
