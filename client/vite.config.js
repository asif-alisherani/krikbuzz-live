import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
const versionServiceWorker=()=>({name:'version-service-worker',apply:'build',closeBundle(){const index=readFileSync(resolve('dist/index.html'));const version=createHash('sha256').update(index).digest('hex').slice(0,16),p=resolve('dist/sw.js');writeFileSync(p,readFileSync(p,'utf8').replace('__BUILD_VERSION__',version))}});
export default defineConfig({plugins:[react(),versionServiceWorker()],server:{host:'0.0.0.0',port:5173,strictPort:true,allowedHosts:[process.env.VITE_DEV_ALLOWED_HOST,process.env.E2B_SANDBOX_ID&&`5173-${process.env.E2B_SANDBOX_ID}.e2b.app`].filter(Boolean),proxy:{'/api':'http://127.0.0.1:3000','/ws':{target:'ws://127.0.0.1:3000',ws:true}}}});
