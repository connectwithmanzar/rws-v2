// RWS schema smoke test. Runs every migration on an in-memory Postgres 17 (PGlite) and checks
// grants, RLS, the pay rule, referral publish guard, report auto-unpublish, queue and AI budget helpers.
// Usage: npm i -D @electric-sql/pglite && node db/tests/schema-smoke.test.mjs   (set MIGRATIONS_DIR if needed)
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
const dir=process.env.MIGRATIONS_DIR || new URL('../migrations', import.meta.url).pathname;
for (const f of fs.readdirSync(dir).sort()) {
  try { await db.exec(fs.readFileSync(`${dir}/${f}`,'utf8')); console.log('applied', f); }
  catch(e){ console.log('FAIL', f, e.message); process.exit(1); }
}
const q=async(s)=> (await db.query(s)).rows;
console.log(await q(`select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE'`));
console.log(await q(`select (select count(*) from referral_programs) rp,(select count(*) from companies) co,(select count(*) from categories) cat,(select count(*) from sources) src`));
// public role must not read any base table
const t=await q(`select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE'`);
const bad=[];for(const r of t){const x=await q(`select has_table_privilege('rws_public','public.${r.table_name}','select') p`); if(x[0].p) bad.push(r.table_name);}
console.log('public-readable tables:', bad);
console.log(await q(`select has_table_privilege('rws_public','public.public_jobs','select') v, has_function_privilege('rws_public','public.subscribe(text,text[],text,text)','execute') f, has_function_privilege('rws_public','public.claim_task(text,text)','execute') claim`));
// functional tests as owner
const h='a'.repeat(64), h2='b'.repeat(64);
console.log(await q(`select subscribe('Test@Example.com', array['ai'], 'v1', '${h}') s, confirm_subscription('${h}') c, unsubscribe('${h}') u`));
console.log(await q(`select rate_limit_hit('subscribe','${h}',60,2) a, rate_limit_hit('subscribe','${h}',60,2) b, rate_limit_hit('subscribe','${h}',60,2) c`));
await db.exec(`insert into companies(name,slug,domain,verification_tier) values ('Acme','acme','acme.com','A');`);
await db.exec(`insert into jobs(company_id,source_id,title,slug,summary,work_type,apply_url,source_url,status,pay_min,currency,pay_period)
 select c.id,s.id,'Part-time data labeller','acme-labeller','Short own summary','part_time','https://acme.com/apply','https://acme.com/jobs/1','approved',10,'USD','hour' from companies c, sources s where c.slug='acme' and s.kind='manual'`);
try{ await db.exec(`insert into jobs(company_id,source_id,title,slug,summary,work_type,apply_url,source_url,status) select c.id,s.id,'No pay gig','acme-nopay','x','freelance','https://acme.com/a','https://acme.com/b','approved' from companies c, sources s where c.slug='acme' and s.kind='manual'`); console.log('PAY CHECK FAILED TO BLOCK'); }catch(e){console.log('pay rule blocks:', e.message.slice(0,60));}
const j=(await q(`select id, search_tsv::text t from jobs where slug='acme-labeller'`))[0]; console.log('tsv', j.t);
console.log(await q(`select count(*) from public_jobs`));
console.log(await q(`select log_click('apply_out','${j.id}','telegram','IN') url`));
await q(`select report_job('${j.id}','scam',null,'${h}')`); await q(`select report_job('${j.id}','scam',null,'${h2}')`);
console.log(await q(`select status, report_count from jobs where id='${j.id}'`), await q(`select count(*) from public_jobs`));
try{ await db.exec(`update admin_audit set actor='x'`); console.log('AUDIT MUTABLE'); }catch(e){console.log('audit append-only:', e.message);}
try{ await db.exec(`update referral_programs set status='published' where slug='micro1'`); console.log('REFERRAL PUBLISHED?!'); }catch(e){console.log('referral publish blocked:', e.message.slice(0,70));}
console.log(await q(`select ai_budget_take('gemini',2) a, ai_budget_take('gemini',2) b, ai_budget_take('gemini',2) c`));
await db.exec(`insert into job_queue(queue,idempotency_key) values ('vet','vet:test-0001')`);
console.log((await q(`select status,attempts from claim_task('vet','w1')`)));
console.log(await q(`select * from calibration_status`));
console.log(await q(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and relkind='r' and not relrowsecurity`));
const expectFail=async(role,sql,label)=>{ try{ await db.exec(`set role ${role}; ${sql}`); console.log('UNEXPECTED OK:',label);}catch(e){console.log('denied ok:',label);} finally{ await db.exec('reset role'); } };
await expectFail('rws_public','select * from jobs','public reads jobs');
await expectFail('rws_public','select * from subscribers','public reads subscribers');
await expectFail('rws_public',"select claim_task('vet','x')",'public claims tasks');
await expectFail('rws_worker',"update referral_programs set notes='x'",'worker edits referral terms');
await expectFail('rws_worker',"delete from jobs",'worker deletes jobs');
await expectFail('rws_admin',"delete from jobs",'admin hard-deletes jobs');
await db.exec('set role rws_public'); console.log('public view rows as rws_public:', (await q('select count(*) from public_referral_programs'))[0]); await db.exec('reset role');
await db.exec('set role rws_worker'); console.log('worker sees subscribers:', (await q('select count(*) from subscribers'))[0]); await db.exec('reset role');
