create table if not exists mails (
  id uuid primary key,
  owner text not null,
  stage text not null,
  content_key text not null,
  filename text not null default '',
  subject text not null,
  from_name text not null,
  from_email text not null default '',
  mail_date timestamptz,
  date_raw text not null default '',
  body text not null,
  preview text not null default '',
  handled boolean not null default false,
  replied boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists mails_owner_stage_content_key_idx
  on mails (owner, stage, content_key);

create index if not exists mails_owner_stage_created_idx
  on mails (owner, stage, created_at desc);
