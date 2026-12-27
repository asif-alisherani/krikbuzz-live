"""Static, no-network deployment guard tests; not Docker, TLS or hosted verification."""
import os,subprocess,unittest
from pathlib import Path
import yaml
root=Path(__file__).resolve().parents[1]
class DeploymentSafety(unittest.TestCase):
 def test_private_backends_and_restart(self):
  compose=yaml.safe_load((root/'compose.deploy.yml').read_text());s=compose['services'];self.assertEqual(s['web']['ports'],['127.0.0.1:8080:80'])
  for name in ('postgres','redis','api','simulator','outbox','ai'):self.assertNotIn('ports',s[name])
  for name in ('postgres','redis','api','simulator','outbox','ai'):self.assertEqual(s[name]['restart'],'unless-stopped')
  self.assertEqual(s['api']['environment']['AVATAR_STORAGE'],'${AVATAR_STORAGE:-database}');self.assertEqual(s['api']['environment']['VISUAL_SIMULATION_ENABLED'],'${VISUAL_SIMULATION_ENABLED:-false}')
 def test_proxy_trust_boundary(self):
  outer=(root/'infra/nginx-host-https.conf.example').read_text();inner=(root/'infra/nginx.conf').read_text()
  self.assertIn('proxy_set_header X-Forwarded-For $remote_addr;',outer);self.assertNotIn('$proxy_add_x_forwarded_for',outer);self.assertIn('proxy_set_header X-Forwarded-For $krikbuzz_client_ip;',inner)
  self.assertIn('proxy_pass http://127.0.0.1:8080;',outer);self.assertIn('proxy_set_header Upgrade $http_upgrade;',outer);self.assertIn('proxy_set_header Upgrade $http_upgrade;',inner)
 def test_side_effect_scripts_require_confirmation(self):
  env={k:v for k,v in os.environ.items() if not k.startswith(('CONFIRM_','STAGING_','DEPLOY_'))}
  for script in ('backup-encrypted.sh','compose-backup-encrypted.sh','restore-disposable.sh','deploy-isolated-staging.sh','staging-restart-check.sh'):
   with self.subTest(script=script):
    r=subprocess.run([str(root/'scripts'/script)],env=env,capture_output=True,text=True,timeout=5);self.assertEqual(r.returncode,2)
 def test_github_ci_has_isolated_urls_and_skip_gate(self):
  text=(root/'.github/workflows/ci.yml').read_text()
  for key in ('TEST_SIMULATION_DATABASE_URL','TEST_CONTINUITY_DATABASE_URL','TEST_RANKING_DATABASE_URL','TEST_PROFILE_DATABASE_URL','TEST_FAVORITES_DATABASE_URL','local-migration-seed-check.sh','Unexpected skipped tests','scripts/test-*.py'):self.assertIn(key,text)
if __name__=='__main__':unittest.main()
