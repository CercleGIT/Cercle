create table ia_usage (
  user_id uuid not null references profiles(id) on delete cascade,
  jour date not null default current_date,
  n int not null default 0,
  primary key (user_id, jour)
);
alter table ia_usage enable row level security;

create function public.compter_ia(limite int) returns boolean language plpgsql security definer set search_path = public as $$
declare total int;
begin
  insert into ia_usage(user_id, jour, n) values (auth.uid(), current_date, 1)
  on conflict (user_id, jour) do update set n = ia_usage.n + 1
  returning ia_usage.n into total;
  return total <= limite;
end $$;
