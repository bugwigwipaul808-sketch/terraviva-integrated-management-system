-- TIMS core: identity, roles, permissions, audit
create table public.profiles(
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text, email text, created_at timestamptz not null default now());

create table public.roles(
  id uuid primary key default gen_random_uuid(),
  name text not null unique, description text,
  is_super boolean not null default false,
  created_at timestamptz not null default now());

create table public.role_permissions(
  role_id uuid not null references public.roles(id) on delete cascade,
  module text not null,
  can_view boolean not null default false, can_create boolean not null default false,
  can_edit boolean not null default false, can_delete boolean not null default false,
  can_approve boolean not null default false,
  primary key(role_id,module));

create table public.user_roles(
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  primary key(user_id,role_id));

create schema if not exists private;
grant usage on schema private to authenticated;

create table private.setup(code_hash text not null, used boolean not null default false);
create table private.counters(prefix text primary key, n int not null default 0);

create function private.is_super() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.user_roles u join public.roles r on r.id=u.role_id
    where u.user_id=(select auth.uid()) and r.is_super) $$;

create function private.has_perm(m text, a text) returns boolean language sql stable security definer set search_path='' as $$
  select private.is_super() or exists(
    select 1 from public.user_roles u join public.role_permissions p on p.role_id=u.role_id
    where u.user_id=(select auth.uid()) and p.module=m and case a
      when 'view' then p.can_view when 'create' then p.can_create when 'edit' then p.can_edit
      when 'delete' then p.can_delete when 'approve' then p.can_approve else false end) $$;

create function private.next_no(p text) returns text language plpgsql security definer set search_path='' as $$
declare v int;
begin
  insert into private.counters as c(prefix,n) values(p,1)
    on conflict(prefix) do update set n=c.n+1 returning n into v;
  return p||'-'||lpad(v::text,5,'0');
end $$;

create function private.assign_no() returns trigger language plpgsql security definer set search_path='' as $$
begin
  new := jsonb_populate_record(new, jsonb_build_object(tg_argv[0], private.next_no(tg_argv[1])));
  return new;
end $$;

create function private.on_new_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.profiles(id,email,full_name)
  values(new.id,new.email,coalesce(new.raw_user_meta_data->>'full_name',new.email));
  return new;
end $$;
create trigger tims_new_user after insert on auth.users for each row execute function private.on_new_user();
create table public.lookups(id uuid primary key default gen_random_uuid(), kind text not null, name text not null, unique(kind,name));

create table public.departments(id uuid primary key default gen_random_uuid(),
  name text not null unique, description text, head_id uuid, annual_work_plan text, activities text,
  performance_indicators text, achievements text, challenges text);

create table public.employees(id uuid primary key default gen_random_uuid(), employee_no text unique,
  user_id uuid unique references public.profiles(id) on delete set null,
  full_name text not null, gender text, phone text, email text, address text,
  department_id uuid references public.departments(id), position text, employment_type text, employment_date date,
  supervisor_id uuid references public.employees(id), qualifications text, job_description text,
  training_records text, status text not null default 'Active', photo text, documents text);
alter table public.departments add foreign key(head_id) references public.employees(id) on delete set null;

create table public.members(id uuid primary key default gen_random_uuid(), member_no text unique,
  user_id uuid unique references public.profiles(id) on delete set null,
  full_name text not null, gender text, date_of_birth date, nationality text, country text, region text, district text,
  phone text, email text, address text, occupation text, education text, skills text,
  category text, registration_date date default current_date, expiry_date date,
  status text not null default 'Pending', emergency_contact text, photo text, documents text);

create table public.contribution_charges(id uuid primary key default gen_random_uuid(), charge_no text unique,
  member_id uuid not null references public.members(id), category text not null, period text not null default '',
  expected_amount numeric(14,2) not null check(expected_amount>=0), due_date date, remarks text,
  cancelled boolean not null default false,
  unique(member_id,category,period));

create table public.contribution_payments(id uuid primary key default gen_random_uuid(), payment_no text unique,
  charge_id uuid not null references public.contribution_charges(id),
  member_id uuid references public.members(id),
  amount numeric(14,2) not null check(amount>0), payment_date date not null default current_date,
  method text not null, reference text, status text not null default 'Under Verification',
  recorded_by uuid references public.profiles(id), verified_by uuid references public.profiles(id), verified_at timestamptz,
  receipt_no text unique, remarks text);

create table public.projects(id uuid primary key default gen_random_uuid(), project_no text unique,
  name text not null, description text, objectives text, location text,
  coordinator_id uuid references public.employees(id), department_id uuid references public.departments(id),
  funding_source text, partners text, start_date date, end_date date, budget numeric(14,2) default 0,
  target_beneficiaries int default 0, beneficiaries_reached int default 0, progress numeric(5,1) not null default 0,
  achievements text, challenges text, indicators text, status text not null default 'Proposed', documents text);

create table public.project_activities(id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade, title text not null,
  deadline date, planned_value numeric default 0, achieved_value numeric default 0,
  weight numeric not null default 1 check(weight>0), status text not null default 'Planned', evidence text, notes text);

create table public.income(id uuid primary key default gen_random_uuid(), ref_no text unique,
  category text not null, amount numeric(14,2) not null check(amount>0), date_received date not null default current_date,
  source text, description text, method text, project_id uuid references public.projects(id),
  department_id uuid references public.departments(id), documents text,
  status text not null default 'Pending', recorded_by uuid references public.profiles(id),
  approved_by uuid references public.profiles(id));

create table public.expenses(id uuid primary key default gen_random_uuid(), expense_no text unique,
  category text not null, description text not null, amount numeric(14,2) not null check(amount>0),
  date date not null default current_date, department_id uuid references public.departments(id),
  project_id uuid references public.projects(id), requested_by uuid references public.profiles(id),
  approved_by uuid references public.profiles(id), paid_by text, payment_reference text, documents text,
  status text not null default 'Pending');

create table public.budgets(id uuid primary key default gen_random_uuid(), name text not null,
  type text not null default 'Annual', year int not null, department_id uuid references public.departments(id),
  project_id uuid references public.projects(id), amount numeric(14,2) not null check(amount>=0),
  status text not null default 'Draft', notes text);

create table public.correspondence(id uuid primary key default gen_random_uuid(), ref_no text unique,
  type text not null default 'Incoming', subject text not null, sender text, recipient text, organization text,
  date_received date, date_sent date, officer_id uuid references public.employees(id), action_required text,
  deadline date, status text not null default 'Received', attachments text, remarks text);

create table public.meetings(id uuid primary key default gen_random_uuid(), title text not null,
  meeting_date date not null, start_time time, venue text, agenda text, participants text, attendance text,
  minutes text, decisions text, responsibilities text, follow_up text, status text not null default 'Scheduled', attachments text);

create table public.records(id uuid primary key default gen_random_uuid(), title text not null, type text not null,
  record_date date, description text, visible_to_members boolean not null default false, attachments text);

create table public.tasks(id uuid primary key default gen_random_uuid(), title text not null, description text,
  assignee_id uuid references public.employees(id), department_id uuid references public.departments(id),
  due_date date, progress int not null default 0 check(progress between 0 and 100),
  status text not null default 'Pending', update_notes text);

create table public.visitors(id uuid primary key default gen_random_uuid(), visitor_no text unique,
  full_name text not null, organization text, job_title text, phone text, email text, nationality text, country text,
  purpose text, person_to_visit text, department_id uuid references public.departments(id),
  visit_date date not null default current_date, arrival_time time, departure_time time, category text,
  status text not null default 'Pre-registered', outcome text, follow_up boolean not null default false,
  follow_up_date date, remarks text);

create table public.leave_requests(id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id), type text not null, start_date date not null,
  end_date date not null, reason text, documents text, status text not null default 'Submitted', review_notes text,
  check(end_date>=start_date));

create table public.attendance(id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id), date date not null default current_date,
  status text not null default 'Present', time_in time, time_out time, notes text, unique(employee_id,date));

create table public.monthly_reports(id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id), department_id uuid references public.departments(id),
  month date not null, activities_planned text, activities_implemented text, achievements text, challenges text,
  solutions text, beneficiaries int default 0, not_completed text, not_completed_reasons text, lessons text,
  recommendations text, next_month_plan text, documents text, photos text, comments text,
  status text not null default 'Draft', review_notes text, submitted_at timestamptz, unique(employee_id,month));

create table public.stakeholders(id uuid primary key default gen_random_uuid(), name text not null, category text not null,
  contact_person text, phone text, email text, address text, partnership_area text, agreement_start date,
  agreement_end date, status text not null default 'Active', notes text, documents text);

create table public.assets(id uuid primary key default gen_random_uuid(), asset_no text unique, name text not null,
  category text, serial_no text, purchase_date date, value numeric(14,2), location text,
  custodian_id uuid references public.employees(id), condition text default 'Good', notes text, documents text);

create table public.procurement(id uuid primary key default gen_random_uuid(), request_no text unique,
  item text not null, quantity int not null default 1, estimated_cost numeric(14,2), supplier text,
  department_id uuid references public.departments(id), needed_by date, justification text,
  status text not null default 'Requested', documents text);

create table public.announcements(id uuid primary key default gen_random_uuid(), title text not null, body text not null,
  audience text not null default 'Everyone', publish_date date not null default current_date);

create table public.audit_log(id bigint generated always as identity primary key, at timestamptz not null default now(),
  user_id uuid, table_name text not null, record_id text, action text not null, old_data jsonb, new_data jsonb);

do $$ declare r record; begin
  for r in select * from (values ('members','member_no','TV-M'),('employees','employee_no','TV-E'),
   ('contribution_charges','charge_no','CON'),('contribution_payments','payment_no','PAY'),('projects','project_no','PRJ'),
   ('income','ref_no','INC'),('expenses','expense_no','EXP'),('correspondence','ref_no','COR'),('visitors','visitor_no','VIS'),
   ('assets','asset_no','AST'),('procurement','request_no','PRQ')) v(t,c,p)
  loop execute format('create trigger a_assign_no before insert on public.%I for each row execute function private.assign_no(%L,%L)',r.t,r.c,r.p); end loop;
end $$;
-- ownership helpers
create function private.my_employee() returns uuid language sql stable security definer set search_path='' as $$
  select id from public.employees where user_id=(select auth.uid()) $$;
create function private.my_member() returns uuid language sql stable security definer set search_path='' as $$
  select id from public.members where user_id=(select auth.uid()) $$;
create function private.heads(d uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.departments where id=d and head_id=private.my_employee()) $$;
create function private.supervises(e uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.employees x where x.id=e and (x.supervisor_id=private.my_employee()
    or private.heads(x.department_id))) $$;
create function private.is_org_user() returns boolean language sql stable security definer set search_path='' as $$
  select private.my_member() is not null or private.my_employee() is not null
    or exists(select 1 from public.user_roles where user_id=(select auth.uid())) $$;

-- module permissions on every table
do $$ declare r record; begin
  for r in select * from (values ('members','members'),('contribution_charges','contributions'),('contribution_payments','contributions'),
   ('income','finance'),('expenses','finance'),('budgets','finance'),('correspondence','secretary'),('meetings','secretary'),
   ('records','secretary'),('tasks','secretary'),('visitors','visitors'),('employees','hr'),('leave_requests','hr'),
   ('attendance','hr'),('monthly_reports','reports'),('departments','departments'),('projects','projects'),
   ('project_activities','projects'),('stakeholders','partners'),('assets','assets'),('procurement','assets'),
   ('announcements','announcements'),('lookups','settings')) v(t,m)
  loop
    execute format('alter table public.%I enable row level security',r.t);
    execute format('create policy p_sel on public.%I for select to authenticated using (private.has_perm(%L,''view''))',r.t,r.m);
    execute format('create policy p_ins on public.%I for insert to authenticated with check (private.has_perm(%L,''create''))',r.t,r.m);
    execute format('create policy p_upd on public.%I for update to authenticated using (private.has_perm(%L,''edit'') or private.has_perm(%L,''approve'')) with check (private.has_perm(%L,''edit'') or private.has_perm(%L,''approve''))',r.t,r.m,r.m,r.m,r.m);
    execute format('create policy p_del on public.%I for delete to authenticated using (private.has_perm(%L,''delete''))',r.t,r.m);
  end loop;
end $$;

-- shared reference data
create policy ref_sel on public.lookups for select to authenticated using (private.is_org_user());
create policy ref_sel on public.departments for select to authenticated using (private.is_org_user());

-- self service
create policy own_sel on public.members for select to authenticated using (user_id=(select auth.uid()));
create policy own_upd on public.members for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy own_sel on public.contribution_charges for select to authenticated using (member_id=private.my_member());
create policy own_sel on public.contribution_payments for select to authenticated using (member_id=private.my_member());
create policy own_sel on public.employees for select to authenticated using (user_id=(select auth.uid()) or private.supervises(id));
create policy own_sel on public.tasks for select to authenticated using (assignee_id=private.my_employee() or private.heads(department_id));
create policy own_ins on public.tasks for insert to authenticated with check (private.heads(department_id));
create policy own_upd on public.tasks for update to authenticated using (assignee_id=private.my_employee() or private.heads(department_id)) with check (assignee_id=private.my_employee() or private.heads(department_id));
create policy own_sel on public.leave_requests for select to authenticated using (employee_id=private.my_employee() or private.supervises(employee_id));
create policy own_ins on public.leave_requests for insert to authenticated with check (employee_id=private.my_employee() and status='Submitted');
create policy sup_upd on public.leave_requests for update to authenticated using (private.supervises(employee_id)) with check (private.supervises(employee_id));
create policy own_sel on public.monthly_reports for select to authenticated using (employee_id=private.my_employee() or (status<>'Draft' and private.heads(department_id)));
create policy own_ins on public.monthly_reports for insert to authenticated with check (employee_id=private.my_employee() and status in ('Draft','Submitted'));
create policy own_upd on public.monthly_reports for update to authenticated using (employee_id=private.my_employee() and status in ('Draft','Changes Requested')) with check (employee_id=private.my_employee() and status in ('Draft','Submitted','Changes Requested'));
create policy head_upd on public.monthly_reports for update to authenticated using (status<>'Draft' and private.heads(department_id)) with check (private.heads(department_id));
create policy pub_sel on public.announcements for select to authenticated using (private.is_org_user() and publish_date<=current_date
  and (audience='Everyone' or (audience='Members' and private.my_member() is not null) or (audience='Staff' and private.my_employee() is not null)));
create policy pub_sel on public.records for select to authenticated using (visible_to_members and private.is_org_user());

-- identity tables
alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_roles enable row level security;
alter table public.audit_log enable row level security;
create policy sel on public.profiles for select to authenticated using (id=(select auth.uid()) or private.is_org_user());
create policy sel on public.roles for select to authenticated using (private.is_org_user());
create policy sel on public.role_permissions for select to authenticated using (private.is_org_user());
create policy sel on public.user_roles for select to authenticated using (user_id=(select auth.uid()) or private.has_perm('users','view'));
-- only a super admin may touch super roles
create policy ins on public.roles for insert to authenticated with check (private.has_perm('users','create') and (not is_super or private.is_super()));
create policy upd on public.roles for update to authenticated using (private.has_perm('users','edit') and (not is_super or private.is_super())) with check (not is_super or private.is_super());
create policy del on public.roles for delete to authenticated using (private.has_perm('users','delete') and not is_super);
create policy wr on public.role_permissions for all to authenticated using (private.is_super()) with check (private.is_super());
create policy ins on public.user_roles for insert to authenticated with check (private.has_perm('users','create')
  and (private.is_super() or (user_id<>(select auth.uid()) and not exists(select 1 from public.roles r where r.id=role_id and r.is_super))));
create policy del on public.user_roles for delete to authenticated using (private.has_perm('users','delete')
  and (private.is_super() or not exists(select 1 from public.roles r where r.id=role_id and r.is_super)));
create policy sel on public.audit_log for select to authenticated using (private.has_perm('audit','view'));
-- Business rules enforced in the database (not only in the screens).
-- auth.uid() is null for trusted server-side SQL, which is left alone.
create function private.guard_payment() returns trigger language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid();
begin
  if tg_op='DELETE' then
    if old.receipt_no is not null then raise exception 'Verified payments cannot be deleted'; end if;
    return old;
  end if;
  select member_id into new.member_id from public.contribution_charges where id=new.charge_id and not cancelled;
  if new.member_id is null then raise exception 'Charge not found or cancelled'; end if;
  if tg_op='INSERT' then
    new.status='Under Verification'; new.recorded_by=u; new.verified_by=null; new.verified_at=null; new.receipt_no=null;
    return new;
  end if;
  new.recorded_by=old.recorded_by; new.receipt_no=old.receipt_no; new.verified_by=old.verified_by; new.verified_at=old.verified_at;
  if old.status='Cancelled' then raise exception 'A cancelled payment is locked'; end if;
  if old.status='Verified' then
    if new.status not in ('Verified','Cancelled') or (new.amount,new.charge_id,new.payment_date,new.method,new.reference)
       is distinct from (old.amount,old.charge_id,old.payment_date,old.method,old.reference) then
      raise exception 'A verified payment is locked. It can only be cancelled.'; end if;
    if new.status='Cancelled' and not private.has_perm('contributions','approve') then raise exception 'Only an approver can cancel a verified payment'; end if;
  elsif new.status is distinct from old.status then
    if new.status in ('Verified','Rejected') then
      if not private.has_perm('contributions','approve') then raise exception 'You are not allowed to verify payments'; end if;
      if old.recorded_by=u and not private.is_super() then raise exception 'The person who recorded a payment cannot verify it'; end if;
      new.verified_by=u; new.verified_at=now();
      if new.status='Verified' then new.receipt_no=private.next_no('TV-RCT'); end if;
    end if;
  end if;
  return new;
end $$;
create trigger b_guard before insert or update or delete on public.contribution_payments for each row execute function private.guard_payment();

-- income and expenses: approval separated from recording; approved entries are locked
create function private.guard_money() returns trigger language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); maker text := tg_argv[0]; o jsonb; n jsonb;
begin
  if u is null then return coalesce(new,old); end if;
  if tg_op='DELETE' then
    if old.status in ('Approved','Paid') then raise exception 'Approved transactions cannot be deleted'; end if;
    return old;
  end if;
  if tg_op='INSERT' then
    new := jsonb_populate_record(new, jsonb_build_object(maker,u,'status','Pending','approved_by',null));
    return new;
  end if;
  o := to_jsonb(old); n := to_jsonb(new);
  new := jsonb_populate_record(new, jsonb_build_object(maker,o->maker,'approved_by',o->'approved_by'));
  if old.status='Cancelled' then raise exception 'A cancelled transaction is locked'; end if;
  if old.status in ('Approved','Paid') then
    if new.amount<>old.amount or new.category<>old.category or new.status not in (old.status,'Paid','Cancelled') then
      raise exception 'An approved transaction is locked'; end if;
    if new.status='Cancelled' and not private.has_perm('finance','approve') then raise exception 'Only an approver can cancel'; end if;
  elsif new.status is distinct from old.status and new.status in ('Approved','Rejected','Paid') then
    if not private.has_perm('finance','approve') then raise exception 'You are not allowed to approve transactions'; end if;
    if new.status='Paid' then raise exception 'Approve the transaction before marking it paid'; end if;
    if (o->>maker)=u::text and not private.is_super() then raise exception 'You cannot approve your own entry'; end if;
    new.approved_by=u;
  end if;
  return new;
end $$;
create trigger b_guard before insert or update or delete on public.income for each row execute function private.guard_money('recorded_by');
create trigger b_guard before insert or update or delete on public.expenses for each row execute function private.guard_money('requested_by');

-- members and staff may only change limited fields of their own records
create function private.guard_self() returns trigger language plpgsql security definer set search_path='' as $$
declare allowed text[];
begin
  if auth.uid() is null then return new; end if;
  if tg_table_name='members' then
    if private.has_perm('members','edit') then return new; end if;
    allowed := array['phone','email','address','occupation','education','skills','emergency_contact','photo','region','district','country'];
  elsif tg_table_name='tasks' then
    if private.has_perm('secretary','edit') or private.heads(old.department_id) then return new; end if;
    allowed := array['progress','status','update_notes'];
  elsif tg_table_name='leave_requests' then
    if new.status is distinct from old.status then
      if old.employee_id=private.my_employee() and not private.is_super() then raise exception 'You cannot review your own leave'; end if;
      if new.status='Approved' and not private.has_perm('hr','approve') then raise exception 'Only an authorised officer can approve leave'; end if;
    end if;
    if private.has_perm('hr','edit') or private.has_perm('hr','approve') then return new; end if;
    if new.status is distinct from old.status and new.status not in ('Supervisor Reviewed','Rejected') then
      raise exception 'A supervisor may mark leave as Supervisor Reviewed or Rejected'; end if;
    allowed := array['status','review_notes'];
  else
    if old.employee_id=private.my_employee() and not private.is_super() and new.status is distinct from old.status
       and new.status in ('Under Review','Approved','Rejected') then raise exception 'You cannot review your own report'; end if;
    if private.has_perm('reports','edit') then return new; end if;
    if old.employee_id=private.my_employee() then
      new.department_id=old.department_id; new.employee_id=old.employee_id; new.review_notes=old.review_notes; return new; end if;
    allowed := array['status','review_notes'];
  end if;
  if (to_jsonb(new)-allowed) is distinct from (to_jsonb(old)-allowed) then
    raise exception 'You may only change: %', array_to_string(allowed,', '); end if;
  return new;
end $$;
create trigger b_guard before update on public.members for each row execute function private.guard_self();
create trigger b_guard before update on public.tasks for each row execute function private.guard_self();
create trigger b_guard before update on public.leave_requests for each row execute function private.guard_self();
create trigger b_guard before update on public.monthly_reports for each row execute function private.guard_self();

create function private.stamp_report() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then select department_id into new.department_id from public.employees where id=new.employee_id; end if;
  new.month := date_trunc('month',new.month)::date;
  if new.status='Submitted' and (tg_op='INSERT' or old.status<>'Submitted') then new.submitted_at=now(); end if;
  return new;
end $$;
create trigger c_stamp before insert or update on public.monthly_reports for each row execute function private.stamp_report();

create function private.project_progress() returns trigger language plpgsql security definer set search_path='' as $$
declare p uuid := coalesce(new.project_id,old.project_id);
begin
  update public.projects set progress=coalesce((select round(100*sum(weight) filter(where status='Completed')/nullif(sum(weight),0),1)
    from public.project_activities where project_id=p and status<>'Cancelled'),0) where id=p;
  return null;
end $$;
create trigger progress after insert or update or delete on public.project_activities for each row execute function private.project_progress();

create function private.audit() returns trigger language plpgsql security definer set search_path='' as $$
declare o jsonb; n jsonb;
begin
  if tg_op<>'INSERT' then o=to_jsonb(old); end if;
  if tg_op<>'DELETE' then n=to_jsonb(new); end if;
  insert into public.audit_log(user_id,table_name,record_id,action,old_data,new_data)
  values(auth.uid(),tg_table_name,coalesce(n->>'id',o->>'id',n->>'user_id',o->>'user_id',n->>'role_id',o->>'role_id'),tg_op,o,n);
  return null;
end $$;
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='public' and tablename<>'audit_log'
  loop execute format('create trigger z_audit after insert or update or delete on public.%I for each row execute function private.audit()',t); end loop;
end $$;
create function public.my_access() returns json language sql stable security definer set search_path='' as $$
  select json_build_object(
    'super', private.is_super(),
    'member_id', private.my_member(), 'employee_id', private.my_employee(),
    'heads', exists(select 1 from public.departments where head_id=private.my_employee()),
    'supervises', exists(select 1 from public.employees where supervisor_id=private.my_employee()),
    'needs_setup', not exists(select 1 from public.user_roles u join public.roles r on r.id=u.role_id where r.is_super),
    'roles', coalesce((select json_agg(r.name) from public.user_roles u join public.roles r on r.id=u.role_id where u.user_id=auth.uid()),'[]'),
    'perms', coalesce((select json_object_agg(module, j) from (
       select p.module, json_build_object('view',bool_or(can_view),'create',bool_or(can_create),'edit',bool_or(can_edit),
         'delete',bool_or(can_delete),'approve',bool_or(can_approve)) j
       from public.user_roles u join public.role_permissions p on p.role_id=u.role_id where u.user_id=auth.uid() group by p.module) x),'{}'))
$$;

create function public.claim_super_admin(code text) returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform 1 from private.setup where not used and code_hash=encode(sha256(convert_to(upper(trim(code)),'UTF8')),'hex') for update;
  if not found then raise exception 'Invalid or already used setup code'; end if;
  insert into public.user_roles(user_id,role_id) select auth.uid(), id from public.roles where is_super limit 1;
  update private.setup set used=true;
end $$;

-- charge every active member in one step (replaces the monthly Excel sheet)
create function public.generate_charges(p_category text, p_period text, p_amount numeric, p_due date, p_member_category text default null)
returns int language plpgsql security invoker set search_path='' as $$
declare n int;
begin
  insert into public.contribution_charges(member_id,category,period,expected_amount,due_date)
  select m.id,p_category,p_period,p_amount,p_due from public.members m
  where m.status='Active' and (p_member_category is null or m.category=p_member_category)
    and not exists(select 1 from public.contribution_charges c where c.member_id=m.id and c.category=p_category and c.period=p_period);
  get diagnostics n = row_count; return n;
end $$;

create view public.charge_balances with (security_invoker=true) as
select c.*, m.full_name member_name, m.member_no, m.category member_category,
  coalesce(p.paid,0) amount_paid, case when c.cancelled then 0 else greatest(c.expected_amount-coalesce(p.paid,0),0) end balance,
  case when c.cancelled then 'Cancelled' when coalesce(p.paid,0)>=c.expected_amount then 'Fully Paid'
       when coalesce(p.pending,0)>0 then 'Under Verification' when c.due_date<current_date then 'Overdue'
       when coalesce(p.paid,0)>0 then 'Partially Paid' else 'Pending' end payment_status
from public.contribution_charges c join public.members m on m.id=c.member_id
left join lateral (select sum(amount) filter(where status='Verified') paid, count(*) filter(where status='Under Verification') pending
  from public.contribution_payments where charge_id=c.id) p on true;

create view public.budget_status with (security_invoker=true) as
select b.*, coalesce(x.spent,0) actual, b.amount-coalesce(x.spent,0) remaining,
  case when b.amount>0 then round(100*coalesce(x.spent,0)/b.amount,1) end utilization
from public.budgets b left join lateral (
  select sum(e.amount) spent from public.expenses e where e.status in ('Approved','Paid')
   and extract(year from e.date)=b.year
   and (b.department_id is null or e.department_id=b.department_id)
   and (b.project_id is null or e.project_id=b.project_id)) x on true;

-- dashboard: security invoker, so each person only totals what they are allowed to read
create function public.dashboard(d_from date, d_to date, dept uuid default null, proj uuid default null, mcat text default null)
returns json language sql stable security invoker set search_path='' as $$
with ch as (select * from public.charge_balances where not cancelled and (mcat is null or member_category=mcat)
              and coalesce(due_date,current_date) between d_from and d_to),
 pay as (select p.* from public.contribution_payments p join public.members m on m.id=p.member_id
          where p.status='Verified' and p.payment_date between d_from and d_to and (mcat is null or m.category=mcat)),
 inc as (select * from public.income where status='Approved' and date_received between d_from and d_to
          and (dept is null or department_id=dept) and (proj is null or project_id=proj)),
 exp as (select * from public.expenses where status in ('Approved','Paid') and date between d_from and d_to
          and (dept is null or department_id=dept) and (proj is null or project_id=proj)),
 mem as (select * from public.members where mcat is null or category=mcat),
 prj as (select * from public.projects where (dept is null or department_id=dept) and (proj is null or id=proj))
select json_build_object(
 'members',(select count(*) from mem), 'members_active',(select count(*) from mem where status='Active'),
 'members_inactive',(select count(*) from mem where status='Inactive'),
 'employees',(select count(*) from public.employees where status='Active' and (dept is null or department_id=dept)),
 'departments',(select count(*) from public.departments),
 'visitors',(select count(*) from public.visitors where visit_date between d_from and d_to and (dept is null or department_id=dept)),
 'projects_active',(select count(*) from prj where status='Active'), 'projects_completed',(select count(*) from prj where status='Completed'),
 'beneficiaries',(select coalesce(sum(beneficiaries_reached),0) from prj),
 'contributions',(select coalesce(sum(amount),0) from pay),
 'outstanding',(select coalesce(sum(balance),0) from ch),
 'income',(select coalesce(sum(amount),0) from inc)+(case when dept is null and proj is null then (select coalesce(sum(amount),0) from pay) else 0 end),
 'expenditure',(select coalesce(sum(amount),0) from exp),
 'balance',(select coalesce(sum(amount),0) from public.income where status='Approved')
   +(select coalesce(sum(amount),0) from public.contribution_payments where status='Verified')
   -(select coalesce(sum(amount),0) from public.expenses where status in ('Approved','Paid')),
 'pending_approvals',(select count(*) from public.contribution_payments where status='Under Verification')
   +(select count(*) from public.income where status='Pending')+(select count(*) from public.expenses where status='Pending')
   +(select count(*) from public.leave_requests where status in ('Submitted','Supervisor Reviewed','HR Reviewed')),
 'pending_reports',(select count(*) from public.employees e where e.status='Active' and (dept is null or e.department_id=dept)
   and not exists(select 1 from public.monthly_reports r where r.employee_id=e.id and r.status in ('Submitted','Under Review','Approved')
     and r.month=(date_trunc('month',current_date)-interval '1 month')::date)),
 'overdue_tasks',(select count(*) from public.tasks where due_date<current_date and status not in ('Completed','Cancelled') and (dept is null or department_id=dept)),
 'upcoming_meetings',(select count(*) from public.meetings where meeting_date>=current_date and status='Scheduled'),
 'monthly_contributions',(select coalesce(json_agg(json_build_array(k,v) order by k),'[]') from (select to_char(payment_date,'YYYY-MM') k, sum(amount) v from pay group by 1) a),
 'monthly_income',(select coalesce(json_agg(json_build_array(k,v) order by k),'[]') from (select to_char(d,'YYYY-MM') k, sum(a) v from
    (select date_received d, amount a from inc union all select payment_date, amount from pay where dept is null and proj is null) u group by 1) b),
 'monthly_expenditure',(select coalesce(json_agg(json_build_array(k,v) order by k),'[]') from (select to_char(date,'YYYY-MM') k, sum(amount) v from exp group by 1) c),
 'member_growth',(select coalesce(json_agg(json_build_array(k,v) order by k),'[]') from (select to_char(registration_date,'YYYY-MM') k, count(*) v from mem where registration_date between d_from and d_to group by 1) d),
 'project_status',(select coalesce(json_agg(json_build_array(status,v)),'[]') from (select status, count(*) v from prj group by 1) e),
 'department_performance',(select coalesce(json_agg(json_build_array(name,v)),'[]') from (select d.name, round(avg(t.progress),0) v from public.tasks t join public.departments d on d.id=t.department_id group by 1) f),
 'report_status',(select coalesce(json_agg(json_build_array(status,v)),'[]') from (select status, count(*) v from public.monthly_reports where month between date_trunc('month',d_from) and d_to group by 1) g),
 'visitor_stats',(select coalesce(json_agg(json_build_array(k,v) order by k),'[]') from (select to_char(visit_date,'YYYY-MM') k, count(*) v from public.visitors where visit_date between d_from and d_to group by 1) h)
) $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.my_access(), public.claim_super_admin(text), public.generate_charges(text,text,numeric,date,text), public.dashboard(date,date,uuid,uuid,text) to authenticated;
revoke execute on all functions in schema private from public;
grant execute on function private.is_super(), private.has_perm(text,text), private.my_employee(), private.my_member(), private.heads(uuid), private.supervises(uuid), private.is_org_user() to authenticated;
revoke all on all tables in schema public from anon;

-- file uploads: path = module/user-id/filename
insert into storage.buckets(id,name,public,file_size_limit) values('tims','tims',false,10485760);
create policy tims_up on storage.objects for insert to authenticated with check (bucket_id='tims' and (storage.foldername(name))[2]=(select auth.uid())::text and private.is_org_user());
create policy tims_read on storage.objects for select to authenticated using (bucket_id='tims' and (
  (storage.foldername(name))[2]=(select auth.uid())::text or private.has_perm((storage.foldername(name))[1],'view')));

-- names only, so staff pickers work for roles without HR access
create function public.staff_directory() returns table(id uuid, full_name text) language sql stable security definer set search_path='' as $$
 select e.id, e.full_name from public.employees e where private.is_org_user() order by e.full_name $$;
revoke execute on function public.staff_directory() from public, anon;
grant execute on function public.staff_directory() to authenticated;
insert into public.roles(name,is_super,description) values('Super Administrator / CEO',true,'Full access');
insert into public.roles(name) values('Executive Secretary');
insert into public.role_permissions select id,'secretary',True,True,True,True,True from public.roles where name='Executive Secretary';
insert into public.role_permissions select id,'visitors',True,True,True,True,False from public.roles where name='Executive Secretary';
insert into public.role_permissions select id,'members',True,False,False,False,False from public.roles where name='Executive Secretary';
insert into public.role_permissions select id,'reports',True,True,True,False,False from public.roles where name='Executive Secretary';
insert into public.role_permissions select id,'departments',True,False,False,False,False from public.roles where name='Executive Secretary';
insert into public.role_permissions select id,'announcements',True,True,True,True,False from public.roles where name='Executive Secretary';
insert into public.role_permissions select id,'projects',True,False,False,False,False from public.roles where name='Executive Secretary';
insert into public.role_permissions select id,'partners',True,True,True,False,False from public.roles where name='Executive Secretary';
insert into public.role_permissions select id,'hr',True,False,False,False,False from public.roles where name='Executive Secretary';
insert into public.roles(name) values('Treasurer');
insert into public.role_permissions select id,'contributions',True,True,True,True,True from public.roles where name='Treasurer';
insert into public.role_permissions select id,'finance',True,True,True,True,True from public.roles where name='Treasurer';
insert into public.role_permissions select id,'members',True,False,False,False,False from public.roles where name='Treasurer';
insert into public.role_permissions select id,'assets',True,False,False,False,False from public.roles where name='Treasurer';
insert into public.role_permissions select id,'projects',True,False,False,False,False from public.roles where name='Treasurer';
insert into public.role_permissions select id,'departments',True,False,False,False,False from public.roles where name='Treasurer';
insert into public.roles(name) values('Human Resource Officer');
insert into public.role_permissions select id,'hr',True,True,True,True,True from public.roles where name='Human Resource Officer';
insert into public.role_permissions select id,'reports',True,False,False,False,False from public.roles where name='Human Resource Officer';
insert into public.role_permissions select id,'departments',True,False,False,False,False from public.roles where name='Human Resource Officer';
insert into public.roles(name) values('Membership Officer');
insert into public.role_permissions select id,'members',True,True,True,True,False from public.roles where name='Membership Officer';
insert into public.role_permissions select id,'contributions',True,False,False,False,False from public.roles where name='Membership Officer';
insert into public.roles(name) values('Project Coordinator');
insert into public.role_permissions select id,'projects',True,True,True,True,False from public.roles where name='Project Coordinator';
insert into public.role_permissions select id,'departments',True,False,False,False,False from public.roles where name='Project Coordinator';
insert into public.role_permissions select id,'partners',True,False,False,False,False from public.roles where name='Project Coordinator';
insert into public.roles(name) values('M&E Officer');
insert into public.role_permissions select id,'projects',True,False,True,False,False from public.roles where name='M&E Officer';
insert into public.role_permissions select id,'reports',True,False,False,False,False from public.roles where name='M&E Officer';
insert into public.role_permissions select id,'departments',True,False,False,False,False from public.roles where name='M&E Officer';
insert into public.roles(name) values('ICT Administrator');
insert into public.role_permissions select id,'users',True,True,True,True,False from public.roles where name='ICT Administrator';
insert into public.role_permissions select id,'settings',True,True,True,True,False from public.roles where name='ICT Administrator';
insert into public.role_permissions select id,'audit',True,False,False,False,False from public.roles where name='ICT Administrator';
insert into public.roles(name) values('Reception Officer');
insert into public.role_permissions select id,'visitors',True,True,True,False,False from public.roles where name='Reception Officer';
insert into public.roles(name) values('Partnerships Officer');
insert into public.role_permissions select id,'partners',True,True,True,True,False from public.roles where name='Partnerships Officer';
insert into public.role_permissions select id,'projects',True,False,False,False,False from public.roles where name='Partnerships Officer';
insert into public.roles(name) values('Procurement Officer');
insert into public.role_permissions select id,'assets',True,True,True,True,False from public.roles where name='Procurement Officer';
insert into public.role_permissions select id,'departments',True,False,False,False,False from public.roles where name='Procurement Officer';
insert into public.roles(name) values('Department Head');
insert into public.role_permissions select id,'departments',True,False,False,False,False from public.roles where name='Department Head';
insert into public.role_permissions select id,'projects',True,False,False,False,False from public.roles where name='Department Head';
insert into public.roles(name) values('Staff');
insert into public.roles(name) values('Member');
insert into public.departments(name) values('Environmental Conservation');
insert into public.departments(name) values('Sustainable Agriculture');
insert into public.departments(name) values('Youth Empowerment');
insert into public.departments(name) values('Women Empowerment');
insert into public.departments(name) values('Reproductive Health Education');
insert into public.departments(name) values('ICT and Digital Innovation');
insert into public.departments(name) values('Finance and Administration');
insert into public.departments(name) values('Partnerships and Resource Mobilization');
insert into public.departments(name) values('Monitoring, Evaluation and Learning');
insert into public.lookups(kind,name) values ('member_category','Individual Member'),('member_category','Professional Member'),('member_category','Founding Member'),('member_category','Volunteer Member'),('member_category','Student Member'),('member_category','Honorary Member');
insert into public.lookups(kind,name) values ('contribution_category','Monthly'),('contribution_category','Annual'),('contribution_category','Special'),('contribution_category','Emergency'),('contribution_category','Project'),('contribution_category','Voluntary'),('contribution_category','Other');
insert into public.lookups(kind,name) values ('payment_method','Bank Transfer'),('payment_method','Mobile Money'),('payment_method','Cash'),('payment_method','Other');
insert into public.lookups(kind,name) values ('income_category','Membership Contributions'),('income_category','Donations'),('income_category','Grants'),('income_category','Project Funding'),('income_category','Fundraising'),('income_category','Partnership Support'),('income_category','Other Income');
insert into public.lookups(kind,name) values ('expense_category','Office'),('expense_category','Transport'),('expense_category','Communication'),('expense_category','Project'),('expense_category','Administrative'),('expense_category','Staff Allowances'),('expense_category','Procurement'),('expense_category','Training'),('expense_category','Other');
insert into public.lookups(kind,name) values ('visitor_category','Government Official'),('visitor_category','Development Partner'),('visitor_category','Donor'),('visitor_category','NGO Representative'),('visitor_category','Investor'),('visitor_category','Community Representative'),('visitor_category','Researcher'),('visitor_category','Volunteer'),('visitor_category','General Visitor');
insert into public.lookups(kind,name) values ('stakeholder_category','Government Institution'),('stakeholder_category','NGO'),('stakeholder_category','Development Partner'),('stakeholder_category','Donor'),('stakeholder_category','Private Sector'),('stakeholder_category','Community Organization'),('stakeholder_category','Academic Institution'),('stakeholder_category','Other');
insert into public.lookups(kind,name) values ('record_type','Registration Certificate'),('record_type','Constitution'),('record_type','Policy'),('record_type','Memorandum'),('record_type','Official Letter'),('record_type','Partnership Agreement'),('record_type','Board Resolution'),('record_type','Meeting Minutes'),('record_type','Annual Report'),('record_type','Other');
insert into public.lookups(kind,name) values ('leave_type','Annual'),('leave_type','Sick'),('leave_type','Maternity'),('leave_type','Paternity'),('leave_type','Compassionate'),('leave_type','Study'),('leave_type','Unpaid');
insert into private.setup(code_hash) values('c660c040af974a8f94ab0bcd226af703ffe727740663add1f3a683c5db9291a1');
