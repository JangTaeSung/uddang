alter table mails add column if not exists to_line text not null default '';
alter table mails add column if not exists cc_line text not null default '';
