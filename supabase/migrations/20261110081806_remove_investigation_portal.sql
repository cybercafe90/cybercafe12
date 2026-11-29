-- Retire investigator-only access grants. Preserve security_events and the independent security-telemetry pipeline.
DROP TABLE IF EXISTS public.security_investigators;
