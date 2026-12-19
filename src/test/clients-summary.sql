-- Executes the exact production UUID aggregate against inline fixtures; no writes or authentication changes.
WITH fixture_sql AS (SELECT $fixtures$
WITH clients(id,normalized_name) AS (VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,'ana corrigida'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid,'ana corrigida'),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid,'sem contato'),
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd'::uuid,'sem contato'),
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'::uuid,'viviane')
), enriched_bookings(id,client_id,customer_name,customer_phone,service_name,starts_at,status,deleted_at,deposit_cents,payment_status,paid_at) AS (VALUES
 ('a','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,'Ana Corrigida','85999991111','Cílios','2001-01-01 10:00Z'::timestamptz,'completed',NULL::timestamptz,3000,'approved','2001-01-01Z'::timestamptz),
 ('b','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Ana Corrigida','85999991111','Cílios','2001-02-01 10:00Z','completed',NULL,3000,'approved','2001-01-01Z'),
 ('c','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Ana Corrigida','85999991111','Unhas','2001-03-01 10:00Z','completed',NULL,3000,'approved','2001-01-01Z'),
 ('d','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Ana Corrigida','85999991111','Unhas','2001-04-01 10:00Z','confirmed',NULL,3000,'approved','2001-01-01Z'),
 ('e','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Ana Corrigida','85999991111','Unhas','2001-05-01 10:00Z','cancelled','2001-05-01 13:00Z',3000,'approved','2001-01-01Z'),
 ('f','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Ana Corrigida','85999991111','Unhas','2001-06-01 10:00Z','completed',NULL,3000,'approved','2001-01-01Z'),
 ('g','cccccccc-cccc-4ccc-8ccc-cccccccccccc','Sem contato','','Unhas','2001-07-01 10:00Z','completed',NULL,0,'manual_unpaid',NULL),
 ('h','dddddddd-dddd-4ddd-8ddd-dddddddddddd','sem contato','','Unhas','2001-08-01 10:00Z','completed',NULL,0,'manual_unpaid',NULL),
 ('i','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','Viviane','85999991111','Unhas','2099-01-01 10:00Z','confirmed',NULL,0,'manual_unpaid',NULL)
), raw_finance(booking_id,kind,amount_cents,deleted_at) AS (VALUES
 ('a','revenue',12000,NULL::timestamptz),('b','revenue',12499,NULL),('b','refund',1000,NULL),('c','revenue',9000,'2001-03-02Z'::timestamptz)
), finance_entries AS (SELECT *,''::text AS customer_name FROM raw_finance)
$fixtures$ AS sql), aggregate_sql AS (
 SELECT replace(replace(replace(replace(replace(replace(replace(
 split_part(split_part(p.prosrc,' RETURN (',2),E'\n );',1),
 'WITH performed AS (',f.sql||E'\n, performed AS ('),'public.bookings','enriched_bookings'),'public.clients','clients'),'public.finance_entries','finance_entries'), '_query',quote_literal('')), '_sort',quote_literal('count')), '_offset','0') AS sql
 FROM pg_proc p CROSS JOIN fixture_sql f WHERE p.oid='public.admin_clients(text,text,integer)'::regprocedure
), result AS (
 SELECT ((xpath('/table/row/result/text()',query_to_xml(sql,true,false,'')))[1]::text)::jsonb AS data FROM (SELECT replace(sql,'SELECT jsonb_build_object(''rows''','SELECT jsonb_build_object(''rows''') || ' AS result' AS sql FROM aggregate_sql) q
), client_rows AS (SELECT jsonb_array_elements(data->'rows') AS c FROM result)
SELECT
 (SELECT (data->>'total')::int=4 FROM result) AS uuid_clients_without_duplicates,
 (SELECT (c->>'attendance_count')::int=3 FROM client_rows WHERE c->>'id'='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') AS completed_only,
 (SELECT (c->>'paid_cents')::int=23499 FROM client_rows WHERE c->>'id'='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') AS corrected_revenue_less_refund_without_deposit_duplication,
 (SELECT c->>'last_attendance' LIKE '2001-03-01%' FROM client_rows WHERE c->>'id'='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') AS last_performed_not_pending_or_deleted,
 (SELECT c->'services' @> '[{"name":"Cílios","quantity":2},{"name":"Unhas","quantity":1}]'::jsonb FROM client_rows WHERE c->>'id'='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') AS services_count,
 (SELECT (c->>'attendance_count')::int=1 AND (c->>'paid_cents')::int=3000 FROM client_rows WHERE c->>'id'='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') AS same_name_shared_phone_stays_separate,
 (SELECT count(*)=2 AND sum((c->>'attendance_count')::int)=2 FROM client_rows WHERE c->>'id' IN ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','dddddddd-dddd-4ddd-8ddd-dddddddddddd')) AS insufficient_identity_not_guessed,
 (SELECT count(*)=0 FROM client_rows WHERE c->>'name'='Viviane') AS future_shared_contact_not_attributed;
