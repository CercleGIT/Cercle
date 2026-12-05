insert into mots_interdits (mot, categorie) values
  ('frais de dossier', 'arnaque'), ('frais d''inscription', 'arnaque'), ('frais de formation', 'arnaque'),
  ('payer pour postuler', 'arnaque'), ('caution pour l''emploi', 'arnaque'), ('versement avant embauche', 'arnaque')
on conflict (mot) do nothing;

create function public.alerter_emploi() returns trigger language plpgsql security definer set search_path = public as $$
declare t text; m record; liste text := ''; cat text;
begin
  begin
    t := coalesce(new.titre, '') || ' ' || coalesce(new.description, '') || ' ' || coalesce(new.contact, '');
    if not exists (select 1 from admins where user_id = new.auteur) then
      for m in select mot, categorie from mots_interdits where actif and position(lower(mot) in lower(t)) > 0 limit 5 loop
        liste := liste || case when liste = '' then '' else ', ' end || m.mot;
        cat := m.categorie;
      end loop;
      if liste <> '' then
        insert into alertes(type, cible_id, auteur, extrait, motif, categorie) values ('emploi', new.id, new.auteur, left(new.titre || ' : ' || new.description, 300), liste, cat);
        insert into notifications(user_id, texte, lien) select user_id, '⚠️ Offre d''emploi suspecte détectée (' || cat || ')', '/admin' from admins;
      end if;
    end if;
  exception when others then
    null;
  end;
  return new;
end $$;
create trigger alerte_emplois after insert on emplois for each row execute function public.alerter_emploi();

create function public.alerter_signalement_emploi() returns trigger language plpgsql security definer set search_path = public as $$
declare o record;
begin
  begin
    select auteur, titre into o from emplois where id = new.emploi_id;
    insert into alertes(type, cible_id, auteur, extrait, motif, categorie) values ('emploi', new.emploi_id, o.auteur, left(o.titre, 300), 'Signalée par un membre : ' || new.motif, 'signalement');
    insert into notifications(user_id, texte, lien) select user_id, '🚩 Une offre d''emploi a été signalée', '/admin' from admins;
  exception when others then
    null;
  end;
  return new;
end $$;
create trigger alerte_signalement_emploi after insert on emploi_reports for each row execute function public.alerter_signalement_emploi();
