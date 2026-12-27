// Prevent accidental reuse of the old Aiven testing database migration ledger.
import pg from 'pg';
const client=new pg.Client({connectionString:process.env.PG_DIRECT_DATABASE_URL,connectionTimeoutMillis:10000});
try{
  await client.connect();
  const exists=await client.query("SELECT to_regclass('public._prisma_migrations') AS ledger");
  if(exists.rows[0].ledger){
    const old=await client.query("SELECT 1 FROM public._prisma_migrations WHERE migration_name LIKE '2026080100000%' AND rolled_back_at IS NULL");
    if(old.rowCount)throw Error('Old migration ledger detected. Use a fresh database or reconcile after backup.');
  }
  console.log('Migration ledger preflight passed');
}finally{await client.end()}
