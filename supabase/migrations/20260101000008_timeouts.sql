-- Analytics functions scan raw jsonb source tables; give API roles more headroom than the 8s default.
alter role authenticated set statement_timeout = '45s';
alter role anon set statement_timeout = '15s';
notify pgrst, 'reload config';
