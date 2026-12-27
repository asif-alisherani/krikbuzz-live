import fs from 'node:fs/promises';import {constants} from 'node:fs';import path from 'node:path';
/** Local-development capability; protect with OS permissions. Never log its value. */
export async function readSupervisorCapability(file){
 if(typeof file!=='string'||!path.isAbsolute(file))throw Error('Supervisor capability file must be absolute');
 let handle;try{handle=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW);const st=await handle.stat();if(!st.isFile()||st.nlink!==1||(st.mode&0o077)!==0||typeof process.getuid!=='function'||st.uid!==process.getuid()||st.size<43||st.size>129)throw Error('Unsafe supervisor capability file');const secret=(await handle.readFile({encoding:'utf8'})).trim();if(!/^[-_A-Za-z0-9]{43,128}$/.test(secret))throw Error('Invalid supervisor capability');return secret}finally{await handle?.close()}
}
