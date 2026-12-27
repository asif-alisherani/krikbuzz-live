"""Disposable local database backup plumbing test. Fake age passes bytes through: NO encryption is tested."""
import os,subprocess,tempfile,urllib.parse,re
from pathlib import Path
source=os.environ.get('TEST_BACKUP_DATABASE_URL');target=os.environ.get('TEST_RESTORE_DATABASE_URL');assert source and target,'both disposable database URLs required'
a,b=map(urllib.parse.urlparse,(source,target));assert all(x.hostname in ('localhost','127.0.0.1','::1') for x in (a,b));assert re.fullmatch(r'kb_backuptest_[a-z0-9_]+',a.path[1:]) and re.fullmatch(r'krikbuzz_restore_[a-z0-9_]+',b.path[1:]);assert (a.hostname,a.port,a.username)==(b.hostname,b.port,b.username) and a.path!=b.path
root=Path(__file__).resolve().parents[2]
def envfor(u):return {**os.environ,'PGHOST':u.hostname,'PGPORT':str(u.port or 5432),'PGUSER':urllib.parse.unquote(u.username or ''),'PGPASSWORD':urllib.parse.unquote(u.password or ''),'PGDATABASE':u.path[1:]}
def run(cmd,env,ok=True):
 result=subprocess.run(cmd,cwd=root,env=env,text=True,capture_output=True,timeout=60)
 if ok and result.returncode:raise RuntimeError(f'{cmd[0]} failed: {result.stderr}')
 return result
with tempfile.TemporaryDirectory(prefix='kb-fake-backup-') as directory:
 d=Path(directory);fake=d/'age';fake.write_text('#!/bin/sh\n# Test-only passthrough, performs NO encryption.\nif [ "$1" = -d ]; then cat "$4"; else cat; fi\n');fake.chmod(0o700);identity=d/'identity';identity.write_text('synthetic fake test identity');identity.chmod(0o600);base=envfor(a);base.update({'PATH':str(d)+os.pathsep+os.environ['PATH'],'BACKUP_DIR':str(d/'backup'),'AGE_RECIPIENT':'FAKE-TEST-ONLY'})
 denied=run(['bash','scripts/backup-encrypted.sh'],{**base,'CONFIRM_AUTHORIZED_BACKUP':'no'},False);assert denied.returncode!=0 and not (d/'backup').exists()
 run(['bash','scripts/backup-encrypted.sh'],{**base,'CONFIRM_AUTHORIZED_BACKUP':'yes'});backups=list((d/'backup').glob('*.dump.age'));assert len(backups)==1 and backups[0].stat().st_size>0
 restore=envfor(b);restore.update({'PATH':base['PATH'],'CONFIRM_ISOLATED_RESTORE':'yes','ENCRYPTED_BACKUP':str(backups[0]),'AGE_IDENTITY_FILE':str(identity)})
 denied=run(['bash','scripts/restore-disposable.sh'],{**restore,'CONFIRM_ISOLATED_RESTORE':'no'},False);assert denied.returncode!=0
 run(['bash','scripts/restore-disposable.sh'],restore);count=run(['psql','-X','-At','-c','SELECT count(*) FROM public.matches'],restore).stdout.strip();assert int(count)>0
 assert run(['bash','scripts/restore-disposable.sh'],restore,False).returncode!=0
 print('Local dump/restore guards and schema passed with FAKE passthrough age; encryption and off-host backup NOT tested.')
