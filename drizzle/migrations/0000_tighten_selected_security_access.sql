CREATE OR REPLACE FUNCTION public.import_rows(p_table text, p_rows jsonb, p_offset integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
declare n int;
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'Only admins can import data'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'Rows must be a JSON array'; end if;
  perform set_config('zenith.bulk','on', true);
  case p_table
    when 'src_event' then
      insert into public.src_event(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_targets' then
      insert into public.src_targets(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_campaigns' then
      insert into public.src_campaigns(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_daily_marketing' then
      insert into public.src_daily_marketing(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_people' then
      insert into public.src_people(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_engagement' then
      insert into public.src_engagement(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_registrations' then
      insert into public.src_registrations(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_registration_history' then
      insert into public.src_registration_history(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_checkins' then
      insert into public.src_checkins(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_readme' then
      insert into public.src_readme(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    when 'src_field_guide' then
      insert into public.src_field_guide(row_num, data) select p_offset + ord::int, value from jsonb_array_elements(p_rows) with ordinality as x(value, ord);
    else
      raise exception 'Unknown table %', p_table;
  end case;
  get diagnostics n = row_count;
  return n;
end
$function$;

CREATE OR REPLACE FUNCTION public.reset_source_data()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.has_role(auth.uid(),'admin') then raise exception 'Only admins can reset data'; end if;
  perform set_config('zenith.bulk','on', true);
  delete from public.src_event;
  delete from public.src_targets;
  delete from public.src_campaigns;
  delete from public.src_daily_marketing;
  delete from public.src_people;
  delete from public.src_engagement;
  delete from public.src_registrations;
  delete from public.src_registration_history;
  delete from public.src_checkins;
  delete from public.src_readme;
  delete from public.src_field_guide;
  insert into public.change_log(table_name, action) values ('all source tables','RESET');
  update public.datasets set imported_at = null where id = '2025';
end
$function$;

REVOKE EXECUTE ON FUNCTION public.import_rows(text, jsonb, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_rows(text, jsonb, integer) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.reset_source_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_source_data() TO authenticated, service_role;

DROP POLICY IF EXISTS "everyone reads log" ON public.change_log;
CREATE POLICY "admins read log" ON public.change_log FOR SELECT TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

DROP POLICY IF EXISTS "read" ON public.data_check_expectations;
CREATE POLICY "admins read data checks" ON public.data_check_expectations FOR SELECT TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

DROP POLICY IF EXISTS "read datasets" ON public.datasets;

DROP POLICY IF EXISTS "read" ON public.plan_event;
CREATE POLICY "assigned roles read plan event" ON public.plan_event FOR SELECT TO authenticated
USING ((select public.is_editor((select auth.uid()))) OR (select public.has_role((select auth.uid()), 'member'::public.app_role)));

DROP POLICY IF EXISTS "admin all" ON public.plan_gates;
DROP POLICY IF EXISTS "read" ON public.plan_gates;
CREATE POLICY "assigned roles read plan gates" ON public.plan_gates FOR SELECT TO authenticated
USING ((select public.is_editor((select auth.uid()))) OR (select public.has_role((select auth.uid()), 'member'::public.app_role)));
CREATE POLICY "admins insert plan gates" ON public.plan_gates FOR INSERT TO authenticated
WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "admins update plan gates" ON public.plan_gates FOR UPDATE TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)))
WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "admins delete plan gates" ON public.plan_gates FOR DELETE TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

DROP POLICY IF EXISTS "editors all" ON public.plan_items;
DROP POLICY IF EXISTS "read" ON public.plan_items;
CREATE POLICY "assigned roles read plan items" ON public.plan_items FOR SELECT TO authenticated
USING ((select public.is_editor((select auth.uid()))) OR (select public.has_role((select auth.uid()), 'member'::public.app_role)));
CREATE POLICY "editors insert plan items" ON public.plan_items FOR INSERT TO authenticated
WITH CHECK ((select public.is_editor((select auth.uid()))));
CREATE POLICY "editors update plan items" ON public.plan_items FOR UPDATE TO authenticated
USING ((select public.is_editor((select auth.uid()))))
WITH CHECK ((select public.is_editor((select auth.uid()))));
CREATE POLICY "editors delete plan items" ON public.plan_items FOR DELETE TO authenticated
USING ((select public.is_editor((select auth.uid()))));

DROP POLICY IF EXISTS "read" ON public.src_campaigns;
CREATE POLICY "assigned roles read campaigns" ON public.src_campaigns FOR SELECT TO authenticated
USING ((select public.is_editor((select auth.uid()))) OR (select public.has_role((select auth.uid()), 'member'::public.app_role)));
DROP POLICY IF EXISTS "read" ON public.src_checkins;
CREATE POLICY "assigned roles read checkins" ON public.src_checkins FOR SELECT TO authenticated
USING ((select public.is_editor((select auth.uid()))) OR (select public.has_role((select auth.uid()), 'member'::public.app_role)));
DROP POLICY IF EXISTS "read" ON public.src_daily_marketing;
CREATE POLICY "assigned roles read daily marketing" ON public.src_daily_marketing FOR SELECT TO authenticated
USING ((select public.is_editor((select auth.uid()))) OR (select public.has_role((select auth.uid()), 'member'::public.app_role)));
DROP POLICY IF EXISTS "read" ON public.src_engagement;
CREATE POLICY "assigned roles read engagement" ON public.src_engagement FOR SELECT TO authenticated
USING ((select public.is_editor((select auth.uid()))) OR (select public.has_role((select auth.uid()), 'member'::public.app_role)));