-- Executes the exact production aggregate against inline fixtures; no writes or authentication changes.
WITH fixture_sql AS (SELECT $fixtures$
WITH bookings(id,customer_name,customer_phone,customer_email,service_name,starts_at,ends_at,status,deleted_at) AS (VALUES
 ('a','Ana Corrigida','+55 (85) 99999-1111','ana@example.test','Cílios','2001-01-01 10:00Z'::timestamptz,'2001-01-01 12:00Z'::timestamptz,'completed',NULL::timestamptz),
 ('b','Ana Corrigida','85999991111','ANA@example.test','Cílios','2001-02-01 10:00Z','2001-02-01 12:00Z','completed',NULL),
 ('c','Ana Corrigida','','ana@example.test','Unhas','2001-03-01 10:00Z','2001-03-01 12:00Z','completed',NULL),
 ('d','Ana Corrigida','85999991111','','Unhas','2001-04-01 10:00Z','2001-04-01 12:00Z','confirmed',NULL),
 ('e','Ana Corrigida','85999991111','','Unhas','2001-05-01 10:00Z','2001-05-01 12:00Z','cancelled','2001-05-01 13:00Z'),
 ('f','Ana Corrigida','85999992222','','Unhas','2001-06-01 10:00Z','2001-06-01 12:00Z','completed',NULL),
 ('g','Sem contato','','','Unhas','2001-07-01 10:00Z','2001-07-01 12:00Z','completed',NULL),
 ('h','  sem   contato ','','','Unhas','2001-08-01 10:00Z','2001-08-01 12:00Z','completed',NULL),
 ('i','Viviane','85999991111','','Unhas','2099-01-01 10:00Z','2099-01-01 12:00Z','confirmed',NULL)
), raw_finance(booking_id,kind,amount_cents,deleted_at) AS (VALUES
 ('a','revenue',12000,NULL::timestamptz),('b','revenue',12499,NULL),('b','refund',1000,NULL),('c','revenue',9000,'2001-03-02Z'::timestamptz)
), finance_entries AS (SELECT *,''::text AS customer_name FROM raw_finance), enriched_bookings AS (SELECT *,3000 AS deposit_cents,'approved'::text AS payment_status,'2001-01-01Z'::timestamptz AS paid_at FROM bookings), contacts AS (
$fixtures$ AS sql), aggregate_sql AS (
 SELECT replace(replace(replace(replace(replace(replace(
 split_part(split_part(p.prosrc,' RETURN (',2),E'\n );',1),
 'WITH contacts AS (',f.sql),'public.bookings','enriched_bookings'),'public.finance_entries','finance_entries'), '_query',quote_literal('')), '_sort',quote_literal('count')), '_offset','0') AS sql
 FROM pg_proc p CROSS JOIN fixture_sql f WHERE p.oid='public.admin_clients(text,text,integer)'::regprocedure
), result AS (
 SELECT ((xpath('/table/row/result/text()',query_to_xml(sql,true,false,'')))[1]::text)::jsonb AS data FROM (SELECT replace(sql,'SELECT jsonb_build_object(''rows''','SELECT jsonb_build_object(''rows''') || ' AS result' AS sql FROM aggregate_sql) q
), clients AS (SELECT jsonb_array_elements(data->'rows') AS c FROM result)
SELECT
 (SELECT (data->>'total')::int=4 FROM result) AS no_duplicate_contacts,
 (SELECT (c->>'attendance_count')::int=3 FROM clients WHERE c->>'id'='phone:85999991111:name:ana corrigida') AS completed_only,
 (SELECT (c->>'paid_cents')::int=23499 FROM clients WHERE c->>'id'='phone:85999991111:name:ana corrigida') AS corrected_revenue_less_refund_without_deposit_duplication,
 (SELECT c->>'last_attendance' LIKE '2001-03-01%' FROM clients WHERE c->>'id'='phone:85999991111:name:ana corrigida') AS last_performed_not_pending_or_deleted,
 (SELECT c->'services' @> '[{"name":"Cílios","quantity":2},{"name":"Unhas","quantity":1}]'::jsonb FROM clients WHERE c->>'id'='phone:85999991111:name:ana corrigida') AS services_count,
 (SELECT (c->>'attendance_count')::int=1 AND (c->>'paid_cents')::int=3000 FROM clients WHERE c->>'id'='phone:85999992222') AS homonyms_separate_and_paid_deposit,
 (SELECT count(*)=2 AND sum((c->>'attendance_count')::int)=2 FROM clients WHERE c->>'id' IN ('booking:g','booking:h')) AS no_contact_identity_not_guessed,
 (SELECT count(*)=0 FROM clients WHERE c->>'name'='Viviane') AS future_shared_contact_not_attributed;
