"""Run only on a migrated disposable local privilege-test database; no secrets are printed."""
import os,subprocess,re,secrets,urllib.parse
from pathlib import Path
url=os.environ.get('TEST_PRIVILEGE_DATABASE_URL');assert url,'dedicated TEST_PRIVILEGE_DATABASE_URL required';u=urllib.parse.urlparse(url);assert u.hostname in ('127.0.0.1','localhost','::1') and re.fullmatch(r'(?:kb_privtest_|krikbuzz_privtest_)[a-zA-Z0-9_]+',u.path[1:]);root=Path(__file__).resolve().parents[2];pg_env={**os.environ,'PGHOST':u.hostname,'PGPORT':str(u.port or 5432),'PGDATABASE':u.path[1:],'PGUSER':urllib.parse.unquote(u.username or ''),'PGPASSWORD':urllib.parse.unquote(u.password or '')};role='kb_privtest_'+secrets.token_hex(8)
def sql(query,check=True):return subprocess.run(['psql','-X','-v','ON_ERROR_STOP=1','-At','-c',query],cwd=root,env=pg_env,text=True,capture_output=True,check=check)
try:
 sql(f'CREATE ROLE {role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS')
 subprocess.run(['psql','-X','-v','ON_ERROR_STOP=1','-v',f'runtime_role={role}','-f','infra/postgres-runtime-grants-isolated.sql'],cwd=root,env=pg_env,text=True,capture_output=True,check=True)
 assert sql(f"SELECT has_schema_privilege('{role}','public','USAGE'),has_schema_privilege('{role}','public','CREATE'),has_table_privilege('{role}','public.matches','SELECT'),has_table_privilege('{role}','public.service_policy_audit','INSERT'),has_table_privilege('{role}','public.service_policy_audit','UPDATE'),has_table_privilege('{role}','public._prisma_migrations','SELECT')").stdout.strip()=='t|f|t|t|f|f'
 assert sql(f'SET ROLE {role}; CREATE TABLE public.kb_privtest_forbidden(id integer)',check=False).returncode!=0
 assert sql(f'SET ROLE {role}; SELECT count(*) FROM public._prisma_migrations',check=False).returncode!=0
 assert sql(f'SET ROLE {role}; UPDATE public.service_policy_audit SET outcome=outcome',check=False).returncode!=0
 print('Isolated runtime grant checks passed; real deployment role separation remains unverified.')
finally:
 sql(f'DROP OWNED BY {role}',check=False);sql(f'DROP ROLE IF EXISTS {role}',check=False)
