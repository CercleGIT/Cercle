create table emplois (
  id bigint generated always as identity primary key,
  auteur uuid not null references profiles(id) on delete cascade,
  titre text not null check (char_length(titre) between 5 and 120),
  entreprise text check (char_length(entreprise) <= 100),
  pays text not null check (pays in ('BJ', 'BF', 'CV', 'CI', 'GM', 'GH', 'GN', 'GW', 'LR', 'ML', 'MR', 'NE', 'NG', 'SN', 'SL', 'TG')),
  ville text check (char_length(ville) <= 80),
  type text not null default 'cdi' check (type in ('cdi', 'cdd', 'stage', 'alternance', 'freelance', 'benevolat', 'autre')),
  a_distance boolean not null default false,
  description text not null check (char_length(description) between 20 and 4000),
  salaire text check (char_length(salaire) <= 80),
  contact text not null check (char_length(contact) between 5 and 200),
  date_limite date,
  actif boolean not null default true,
  created_at timestamptz not null default now()
);
create index emplois_pays_idx on emplois (pays, created_at desc);
alter table emplois enable row level security;

create policy "voir les offres" on emplois for select to authenticated using (actif or auteur = auth.uid() or public.est_admin());
create policy "publier une offre" on emplois for insert to authenticated with check (
  auteur = auth.uid()
  and (select count(*) from emplois e where e.auteur = auth.uid() and e.created_at > now() - interval '1 day') < 5);
create policy "modifier mon offre" on emplois for update to authenticated using (auteur = auth.uid() or public.est_admin());
create policy "supprimer mon offre" on emplois for delete to authenticated using (auteur = auth.uid() or public.est_admin());

create table emploi_reports (
  id bigint generated always as identity primary key,
  emploi_id bigint not null references emplois(id) on delete cascade,
  auteur uuid not null references profiles(id) on delete cascade,
  motif text not null default 'non précisé' check (char_length(motif) <= 300),
  created_at timestamptz not null default now(),
  unique (emploi_id, auteur)
);
alter table emploi_reports enable row level security;
create policy "signaler une offre" on emploi_reports for insert to authenticated with check (auteur = auth.uid());
create policy "admin voit les signalements emplois" on emploi_reports for select to authenticated using (public.est_admin());
