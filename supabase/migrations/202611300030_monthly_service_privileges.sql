-- Maintenance/export tooling only; browser clients remain read-only except RPC.
grant all on public.admin_sheets, public.admin_sheet_history, public.admin_sheet_operations to service_role;
grant usage, select on sequence public.admin_sheet_history_id_seq to service_role;
