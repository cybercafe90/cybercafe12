CREATE INDEX IF NOT EXISTS admin_audit_logs_actor_id_idx ON public.admin_audit_logs (actor_id);
CREATE INDEX IF NOT EXISTS application_documents_uploaded_by_idx ON public.application_documents (uploaded_by);
CREATE INDEX IF NOT EXISTS application_remarks_author_id_idx ON public.application_remarks (author_id);
CREATE INDEX IF NOT EXISTS application_status_history_changed_by_idx ON public.application_status_history (changed_by);
CREATE INDEX IF NOT EXISTS applications_category_slug_idx ON public.applications (category_slug);
CREATE INDEX IF NOT EXISTS grievance_email_notifications_grievance_id_idx ON public.grievance_email_notifications (grievance_id);
CREATE INDEX IF NOT EXISTS website_settings_updated_by_idx ON public.website_settings (updated_by);
