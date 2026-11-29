CREATE INDEX IF NOT EXISTS bank_sms_alerts_matched_payment_id_idx ON public.bank_sms_alerts (matched_payment_id);
CREATE INDEX IF NOT EXISTS payment_audit_events_actor_id_idx ON public.payment_audit_events (actor_id);
CREATE INDEX IF NOT EXISTS payment_orders_created_by_idx ON public.payment_orders (created_by);
