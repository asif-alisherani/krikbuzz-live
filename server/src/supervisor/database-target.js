import pg from 'pg';
/** Compare actual database/host/port before connecting separate local-test service identities. */
export async function assertSameDatabase(firstUrl,secondUrl){
 if(!firstUrl||!secondUrl)throw Error('Both supervisor database URLs are required');
 const clients=[firstUrl,secondUrl].map(connectionString=>{const c=new pg.Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:5000});c.on('error',()=>{});return c});
 try{await Promise.all(clients.map(c=>c.connect()));const results=await Promise.all(clients.map(c=>c.query('SELECT current_database() AS name, inet_server_addr()::text AS address, inet_server_port() AS port')));const [a,b]=results.map(x=>x.rows[0]);if(!a?.address||!b?.address||a.name!==b.name||a.address!==b.address||a.port!==b.port)throw Error();}
 catch{throw Error('Supervisor and worker/recovery database targets could not be verified as identical')}
 finally{await Promise.all(clients.map(c=>c.end().catch(()=>{})))}
}
