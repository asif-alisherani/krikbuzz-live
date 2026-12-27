"""Static deployment template checks, not a substitute for Docker build/run.
Requires PyYAML; does not read environment secrets or contact external services.
"""
from pathlib import Path
import yaml
root=Path(__file__).resolve().parents[1]
compose=yaml.safe_load((root/'compose.deploy.yml').read_text())
services=compose['services']
required={'postgres','redis','migrate','seed','api','web','simulator','outbox','push'}
assert required <= services.keys()
assert services['api']['environment']['AVATAR_STORAGE']=='${AVATAR_STORAGE:-database}'
assert services['api']['depends_on']['seed']['condition']=='service_completed_successfully'
assert services['api']['depends_on']['redis']['condition']=='service_healthy'
assert services['web']['ports']==['127.0.0.1:8080:80']
assert services['web']['depends_on']['api']['condition']=='service_healthy'
assert 'VAPID_PRIVATE_KEY' not in services['api']['environment']
assert 'VAPID_PRIVATE_KEY' in services['push']['environment']
assert services['migrate']['restart']=='no' and services['seed']['restart']=='no'
assert 'krikbuzz_api' in services['api']['environment']['DATABASE_URL']
assert 'krikbuzz_migrate' in services['migrate']['environment']['DATABASE_URL']
for svc in ('simulator','outbox','ai','retention','push','fictional-seed','visuals'):
 assert 'krikbuzz_worker' in services[svc]['environment']['DATABASE_URL'], svc
assert services['seed']['environment']['PGUSER']=='krikbuzz_worker'
assert any('create-roles.sql' in str(v) for v in services['postgres']['volumes'])
assert 'mailpit' in services and services['mailpit']['ports']==['127.0.0.1:1025:1025', '127.0.0.1:8025:8025']
roles_sql=(root/'infra/postgres/create-roles.sql').read_text()
assert 'krikbuzz_migrate' in roles_sql and 'GRANT SELECT, INSERT, UPDATE, DELETE' in roles_sql and 'REVOKE CREATE ON SCHEMA public FROM PUBLIC' in roles_sql
server=(root/'infra/Dockerfile.server').read_text();web=(root/'infra/Dockerfile.web').read_text();nginx=(root/'infra/nginx.conf').read_text();ignore=(root/'.dockerignore').read_text().splitlines()
assert 'USER node' in server and 'prisma generate' in server
assert 'npm run build' in web and 'client/dist' in web
host_nginx=(root/'infra/nginx-host-https.conf.example').read_text()
assert 'proxy_set_header X-Forwarded-For $remote_addr;' in host_nginx
assert 'proxy_set_header X-Forwarded-For $krikbuzz_client_ip;' in nginx
assert '127.0.0.1:8080:80' in str(services['web']['ports'])
assert '.env' in ignore and '.env.*' in ignore and 'node_modules' in ignore
def _env_keys(text):
 return {line.split('=',1)[0] for line in text.splitlines() if line and not line.startswith('#') and '=' in line}
assert _env_keys((root/'infra/deploy.env.example').read_text()) <= _env_keys((root/'.env.example').read_text())
print('Static deployment checks passed. Docker build, Compose startup and native sharp runtime remain unverified.')
admin=services['admin-web']
assert admin['ports']==['127.0.0.1:8081:80'] and 'profiles' not in admin and 'healthcheck' in admin
assert admin['depends_on']['api']['condition']=='service_healthy'
admin_image=(root/'infra/Dockerfile.admin').read_text()
assert 'npm run build:admin' in admin_image and '/app/admin/dist' in admin_image
admin_nginx=(root/'infra/nginx-admin.conf').read_text()
assert '/api/' in admin_nginx and 'no-store' in admin_nginx and 'frame-ancestors' in admin_nginx
admin_host=(root/'infra/nginx-host-admin-https.conf.example').read_text()
assert 'deny all;' in admin_host and 'proxy_pass http://127.0.0.1:8081;' in admin_host
assert 'proxy_set_header X-Forwarded-For $remote_addr;' in admin_host
for name in ('AI_PROVIDER_RPM','AI_PROVIDER_RPD','AI_INTERACTIVE_RESERVED_RPM','AI_INTERACTIVE_RESERVED_RPD','AI_PROVIDER_BUDGET_NAMESPACE','AI_COMMENTARY_MAX_ATTEMPTS'):
 assert services['api']['environment'][name]==services['ai']['environment'][name]
print('Admin hosting and shared AI settings static checks passed; hosted access remains unverified.')
