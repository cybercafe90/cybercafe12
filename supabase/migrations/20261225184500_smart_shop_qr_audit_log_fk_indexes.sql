-- Cover Smart Shop audit-log foreign keys.
create index if not exists shop_audit_logs_shop_id_idx
  on public.shop_audit_logs(shop_id);
create index if not exists shop_audit_logs_actor_id_idx
  on public.shop_audit_logs(actor_id);
