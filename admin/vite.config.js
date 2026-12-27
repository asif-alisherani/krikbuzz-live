import {defineConfig} from 'vite';
export default defineConfig({server:{host:'0.0.0.0',port:Number(process.env.ADMIN_PORT||5174),strictPort:true,allowedHosts:[process.env.VITE_ADMIN_ALLOWED_HOST,process.env.E2B_SANDBOX_ID&&`5174-${process.env.E2B_SANDBOX_ID}.e2b.app`].filter(Boolean),proxy:{'/api':process.env.ADMIN_PROXY_TARGET||'http://127.0.0.1:3000'}},build:{outDir:'dist',emptyOutDir:true}});
