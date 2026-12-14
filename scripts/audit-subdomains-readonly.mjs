/** Read-only aggregate audit. No customer records or credential values are printed. */
import { neon } from '@neondatabase/serverless';
try {
  if (!process.env.DATABASE_URL) throw Error('Database binding unavailable');
  const sql = neon(process.env.DATABASE_URL);
  const report = {};
  report.schema = await sql.query(`SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('business_profiles','business_websites','website_subdomains') AND column_name IN ('subdomain','is_alias','site_id','organization_id','published','custom_domain_verified') ORDER BY table_name,column_name`);
  report.primary = await sql.query(`SELECT count(*)::int total,count(*) FILTER(WHERE published)::int published,count(*) FILTER(WHERE subdomain='')::int blank_addresses,count(*) FILTER(WHERE length(subdomain)>30)::int legacy_long_addresses,count(*) FILTER(WHERE subdomain ~ '-[a-z0-9]{4,12}$')::int possible_suffixes,count(*) FILTER(WHERE custom_domain_verified AND custom_domain<>'')::int verified_custom_domains FROM business_profiles`);
  report.additional = await sql.query(`SELECT count(*)::int total,count(*) FILTER(WHERE published)::int published,count(*) FILTER(WHERE length(subdomain)>30)::int legacy_long_addresses FROM business_websites`);
  report.namespace = await sql.query(`SELECT count(*)::int total,(SELECT count(*)::int FROM (SELECT lower(subdomain) FROM website_subdomains GROUP BY lower(subdomain) HAVING count(*)>1) collisions) case_collisions FROM website_subdomains`);
  report.registry_mismatches = await sql.query(`SELECT (SELECT count(*)::int FROM business_profiles p WHERE p.subdomain<>'' AND NOT EXISTS(SELECT 1 FROM website_subdomains r WHERE r.subdomain=p.subdomain AND r.organization_id=p.organization_id AND r.site_id IS NULL)) primary_count,(SELECT count(*)::int FROM business_websites w WHERE w.subdomain<>'' AND NOT EXISTS(SELECT 1 FROM website_subdomains r WHERE r.subdomain=w.subdomain AND r.organization_id=w.organization_id AND r.site_id=w.id)) additional_count`);
  console.log(JSON.stringify(report,null,2));
} catch (error) {
  console.error('Read-only audit unavailable; database error code:', error.code || 'connection');
  process.exitCode = 1;
}
