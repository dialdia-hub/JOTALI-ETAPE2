/*
# JOTALI — Correction complète suppression clients & documents + quota Gratuit inviolable

À exécuter dans le SQL Editor de Supabase (100% idempotent : sans danger si relancé).
Aucune table existante n'est recréée ni effacée.

Ce script corrige définitivement :
1. Politiques RLS `DELETE` et droits `GRANT DELETE` sur `documents`, `clients`, `encaissements` et `relances`.
   (Corrige l'erreur « Document introuvable ou suppression refusée » lorsque la base
   renvoyait 0 ligne supprimée sans message d'erreur.)
2. Suppression d'un client même s'il possède des documents validés :
   - Autorise la mise à NULL de `documents.client_id` uniquement via la cascade FK
     PostgreSQL (`pg_trigger_depth() > 1`) lors de la suppression du client.
   - Une modification manuelle de `client_id` sur un document validé reste bloquée.
3. Numérotation sans réutilisation après suppression (`max` historique au lieu de `count(*) + 1`).
4. Quota des 5 documents gratuits à vie totalement impossible à contourner :
   - Registre serveur immuable `public.historique_docs_valides` (inaccessible directement).
   - Supprimer un document ne supprime JAMAIS sa trace dans ce registre et ne décrémente
     JAMAIS `profiles.compteur_docs_vie`.
   - Interdit de repasser un document validé en `Brouillon`.
   - Interdit toute modification directe de `compteur_docs_vie`, `plan_abonnement`, `role`,
     `statut_compte`, `date_fin_abonnement` par un utilisateur non-admin.
5. Fonctions RPC sécurisées :
   - `public.supprimer_document_utilisateur(p_document_id uuid)` : supprime complètement un
     document (ainsi que ses paiements et relances liés) tout en préservant définitivement
     le compteur des 5 documents gratuits.
   - `public.supprimer_client_utilisateur(p_client_id uuid)` : supprime complètement un
     client tout en conservant ses documents existants sans fiche client rattachée.
*/

-- 1. Registre serveur immuable des documents validés (sans FK vers documents)
create table if not exists public.historique_docs_valides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  document_id uuid,
  type_document text not null check (type_document in ('Devis', 'Facture', 'Recu')),
  numero_document text,
  annee text not null,
  sequence_num integer not null default 0,
  valide_le timestamptz not null default now()
);

create unique index if not exists idx_historique_docs_valides_document_id
  on public.historique_docs_valides (document_id)
  where document_id is not null;

create index if not exists idx_historique_docs_valides_user_seq
  on public.historique_docs_valides (user_id, type_document, annee);

alter table public.historique_docs_valides enable row level security;
revoke all on public.historique_docs_valides from public, anon, authenticated;

-- Reprise idempotente des documents déjà validés
insert into public.historique_docs_valides (user_id, document_id, type_document, numero_document, annee, sequence_num, valide_le)
select
  d.user_id,
  d.id,
  d.type_document,
  d.numero_document,
  to_char(coalesce(d.date_emission, current_date), 'YYYY'),
  coalesce(case when d.numero_document ~ '-[0-9]+$' then regexp_replace(d.numero_document, '^.*-', '')::int else 0 end, 0),
  coalesce(d.created_at, now())
from public.documents d
where d.statut <> 'Brouillon' or d.numero_document is not null
on conflict (document_id) where document_id is not null do nothing;

-- Synchronise compteur_docs_vie sans jamais le réduire
update public.profiles p
set compteur_docs_vie = greatest(
  coalesce(p.compteur_docs_vie, 0),
  (select count(*)::int from public.historique_docs_valides h where h.user_id = p.id)
);

-- 2. Trigger de cycle de vie des documents (suppression client autorisée + quota inviolable)
create or replace function public.handle_document_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan text;
  v_compteur int;
  v_compteur_registre int;
  v_total_valides int;
  v_prefixe text;
  v_annee text;
  v_seq int;
begin
  -- Passage vers un statut validé (nouveau document non brouillon ou validation d'un brouillon)
  if (tg_op = 'INSERT' and new.statut <> 'Brouillon')
     or (tg_op = 'UPDATE' and old.statut = 'Brouillon' and new.statut <> 'Brouillon') then

    select plan_abonnement, compteur_docs_vie
      into v_plan, v_compteur
    from public.profiles
    where id = new.user_id
    for update;

    select count(*)::int
      into v_compteur_registre
    from public.historique_docs_valides
    where user_id = new.user_id;

    v_total_valides := greatest(coalesce(v_compteur, 0), coalesce(v_compteur_registre, 0));

    if v_plan = 'Gratuit' and v_total_valides >= 5 then
      raise exception 'Limite de 5 documents gratuits à vie atteinte.';
    end if;

    v_prefixe := case new.type_document when 'Devis' then 'DEV' when 'Facture' then 'FAC' else 'REC' end;
    v_annee := to_char(coalesce(new.date_emission, current_date), 'YYYY');

    select greatest(
      coalesce((
        select max(h.sequence_num)
        from public.historique_docs_valides h
        where h.user_id = new.user_id
          and h.type_document = new.type_document
          and h.annee = v_annee
      ), 0),
      coalesce((
        select max(case when d.numero_document ~ '-[0-9]+$' then regexp_replace(d.numero_document, '^.*-', '')::int else 0 end)
        from public.documents d
        where d.user_id = new.user_id
          and d.type_document = new.type_document
          and d.numero_document is not null
          and to_char(d.date_emission, 'YYYY') = v_annee
      ), 0)
    ) + 1 into v_seq;

    new.numero_document := v_prefixe || '-' || v_annee || '-' || lpad(v_seq::text, 3, '0');

    -- Trace permanente et incrément du compteur (ne baisse jamais, même après suppression)
    insert into public.historique_docs_valides (user_id, document_id, type_document, numero_document, annee, sequence_num)
    values (new.user_id, new.id, new.type_document, new.numero_document, v_annee, v_seq)
    on conflict (document_id) where document_id is not null do nothing;

    update public.profiles
    set compteur_docs_vie = v_total_valides + 1
    where id = new.user_id;
  end if;

  -- Verrouillage après validation
  if tg_op = 'UPDATE' and old.statut <> 'Brouillon' then
    if new.statut = 'Brouillon' then
      raise exception 'Un document validé ne peut pas repasser en brouillon.';
    end if;

    if new.lignes_items is distinct from old.lignes_items
       or new.montant_total is distinct from old.montant_total
       or new.numero_document is distinct from old.numero_document
       or (
         new.client_id is distinct from old.client_id
         and not (new.client_id is null and pg_trigger_depth() > 1)
       ) then
      raise exception 'Document verrouillé après validation.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_document_lifecycle on public.documents;
create trigger trg_document_lifecycle
  before insert or update on public.documents
  for each row execute function public.handle_document_lifecycle();

-- 3. Protection du profil : empêche toute manipulation directe du compteur ou du forfait via l'API
create or replace function public.protect_profile_quota()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_est_admin boolean := false;
begin
  if current_user <> 'authenticated' then
    return new;
  end if;

  begin
    v_est_admin := coalesce(public.is_super_admin(), false);
  exception when undefined_function then
    v_est_admin := false;
  end;

  if tg_op = 'INSERT' then
    new.compteur_docs_vie := 0;
    new.plan_abonnement := 'Gratuit';
    new.role := 'user';
    new.statut_compte := 'Actif';
    new.date_fin_abonnement := null;
    new.plan_suivant := null;
    new.date_fin_plan_suivant := null;
    return new;
  end if;

  if not v_est_admin then
    if new.compteur_docs_vie is distinct from old.compteur_docs_vie then
      raise exception 'Modification directe du compteur interdite.';
    end if;
    if new.plan_abonnement is distinct from old.plan_abonnement
       or new.role is distinct from old.role
       or new.statut_compte is distinct from old.statut_compte
       or new.date_fin_abonnement is distinct from old.date_fin_abonnement
       or new.plan_suivant is distinct from old.plan_suivant
       or new.date_fin_plan_suivant is distinct from old.date_fin_plan_suivant then
      raise exception 'Modification directe du forfait ou du rôle interdite.';
    end if;
  end if;

  -- Même pour un admin, ne jamais autoriser une baisse sous le nombre réel du registre serveur
  if new.compteur_docs_vie < (select count(*)::int from public.historique_docs_valides where user_id = new.id) then
    new.compteur_docs_vie := (select count(*)::int from public.historique_docs_valides where user_id = new.id);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_profile_quota on public.profiles;
create trigger trg_protect_profile_quota
  before insert or update on public.profiles
  for each row execute function public.protect_profile_quota();

-- 4. Réparation explicite des droits GRANT DELETE et des politiques RLS DELETE
grant delete on public.documents to authenticated;
grant delete on public.clients to authenticated;

do $$
declare
  p record;
begin
  -- Supprime toute ancienne politique DELETE potentiellement restrictive sur documents
  for p in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'documents' and cmd = 'DELETE'
  loop
    execute format('drop policy if exists %I on public.documents', p.policyname);
  end loop;

  create policy "documents_delete_own" on public.documents
    for delete to authenticated
    using (user_id = auth.uid());

  -- Supprime toute ancienne politique DELETE potentiellement restrictive sur clients
  for p in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'clients' and cmd = 'DELETE'
  loop
    execute format('drop policy if exists %I on public.clients', p.policyname);
  end loop;

  create policy "clients_delete_own" on public.clients
    for delete to authenticated
    using (user_id = auth.uid());

  -- Garantit les droits DELETE sur relances et encaissements si présents
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'relances') then
    execute 'grant delete on public.relances to authenticated';
  end if;
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'encaissements') then
    execute 'grant delete on public.encaissements to authenticated';
  end if;
end;
$$;

-- 5. Vérification sûre des clés étrangères (clients, documents, encaissements, relances)
do $$
declare
  r record;
begin
  -- documents.client_id -> ON DELETE SET NULL
  for r in
    select tc.constraint_name
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
    join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
    where tc.table_schema = 'public' and tc.table_name = 'documents' and tc.constraint_type = 'FOREIGN KEY'
      and kcu.column_name = 'client_id' and ccu.table_name = 'clients'
  loop
    execute format('alter table public.documents drop constraint %I', r.constraint_name);
  end loop;
  alter table public.documents
    add constraint documents_client_id_fkey
    foreign key (client_id) references public.clients(id) on delete set null;

  -- documents.document_origine_id -> ON DELETE SET NULL
  for r in
    select tc.constraint_name
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
    join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
    where tc.table_schema = 'public' and tc.table_name = 'documents' and tc.constraint_type = 'FOREIGN KEY'
      and kcu.column_name = 'document_origine_id' and ccu.table_name = 'documents'
  loop
    execute format('alter table public.documents drop constraint %I', r.constraint_name);
  end loop;
  alter table public.documents
    add constraint documents_document_origine_id_fkey
    foreign key (document_origine_id) references public.documents(id) on delete set null;

  -- relances.client_id -> ON DELETE SET NULL
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'relances' and column_name = 'client_id') then
    for r in
      select tc.constraint_name
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
      join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
      where tc.table_schema = 'public' and tc.table_name = 'relances' and tc.constraint_type = 'FOREIGN KEY'
        and kcu.column_name = 'client_id' and ccu.table_name = 'clients'
    loop
      execute format('alter table public.relances drop constraint %I', r.constraint_name);
    end loop;
    alter table public.relances
      add constraint relances_client_id_fkey
      foreign key (client_id) references public.clients(id) on delete set null;
  end if;

  -- relances.document_id -> ON DELETE CASCADE
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'relances' and column_name = 'document_id') then
    for r in
      select tc.constraint_name
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
      join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
      where tc.table_schema = 'public' and tc.table_name = 'relances' and tc.constraint_type = 'FOREIGN KEY'
        and kcu.column_name = 'document_id' and ccu.table_name = 'documents'
    loop
      execute format('alter table public.relances drop constraint %I', r.constraint_name);
    end loop;
    alter table public.relances
      add constraint relances_document_id_fkey
      foreign key (document_id) references public.documents(id) on delete cascade;
  end if;

  -- encaissements.document_id -> ON DELETE CASCADE
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'encaissements' and column_name = 'document_id') then
    for r in
      select tc.constraint_name
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
      join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
      where tc.table_schema = 'public' and tc.table_name = 'encaissements' and tc.constraint_type = 'FOREIGN KEY'
        and kcu.column_name = 'document_id' and ccu.table_name = 'documents'
    loop
      execute format('alter table public.encaissements drop constraint %I', r.constraint_name);
    end loop;
    alter table public.encaissements
      add constraint encaissements_document_id_fkey
      foreign key (document_id) references public.documents(id) on delete cascade;
  end if;

  -- encaissements.recu_auto_id -> ON DELETE SET NULL
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'encaissements' and column_name = 'recu_auto_id') then
    for r in
      select tc.constraint_name
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
      join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
      where tc.table_schema = 'public' and tc.table_name = 'encaissements' and tc.constraint_type = 'FOREIGN KEY'
        and kcu.column_name = 'recu_auto_id' and ccu.table_name = 'documents'
    loop
      execute format('alter table public.encaissements drop constraint %I', r.constraint_name);
    end loop;
    alter table public.encaissements
      add constraint encaissements_recu_auto_id_fkey
      foreign key (recu_auto_id) references public.documents(id) on delete set null;
  end if;
end;
$$;

-- 6. RPC sécurisée de suppression définitive d'un document (sans jamais réinitialiser le quota)
create or replace function public.supprimer_document_utilisateur(p_document_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_doc public.documents%rowtype;
  v_deleted integer := 0;
  v_compteur_final integer := 0;
begin
  if v_uid is null then
    raise exception 'Utilisateur non authentifié.';
  end if;

  select * into v_profile from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'Profil introuvable.';
  end if;

  if v_profile.statut_compte <> 'Actif' then
    raise exception 'Compte en lecture seule ou suspendu.';
  end if;

  if v_profile.plan_abonnement <> 'Gratuit'
     and v_profile.date_fin_abonnement is not null
     and v_profile.date_fin_abonnement < current_date then
    raise exception 'Abonnement expiré : compte en lecture seule.';
  end if;

  select * into v_doc
  from public.documents
  where id = p_document_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'Document introuvable.';
  end if;

  -- Trace permanente obligatoire avant suppression si le document était validé
  if v_doc.statut <> 'Brouillon' or v_doc.numero_document is not null then
    insert into public.historique_docs_valides (user_id, document_id, type_document, numero_document, annee, sequence_num, valide_le)
    values (
      v_doc.user_id,
      v_doc.id,
      v_doc.type_document,
      v_doc.numero_document,
      to_char(coalesce(v_doc.date_emission, current_date), 'YYYY'),
      coalesce(case when v_doc.numero_document ~ '-[0-9]+$' then regexp_replace(v_doc.numero_document, '^.*-', '')::int else 0 end, 0),
      coalesce(v_doc.created_at, now())
    )
    on conflict (document_id) where document_id is not null do nothing;

    select greatest(
      coalesce(v_profile.compteur_docs_vie, 0),
      (select count(*)::int from public.historique_docs_valides where user_id = v_uid)
    ) into v_compteur_final;

    update public.profiles
    set compteur_docs_vie = v_compteur_final
    where id = v_uid;
  else
    v_compteur_final := coalesce(v_profile.compteur_docs_vie, 0);
  end if;

  -- Nettoyage des liens annexes avant suppression définitive
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'relances') then
    execute 'delete from public.relances where document_id = $1 and user_id = $2' using p_document_id, v_uid;
  end if;

  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'encaissements' and column_name = 'recu_auto_id') then
    execute 'update public.encaissements set recu_auto_id = null where recu_auto_id = $1 and user_id = $2' using p_document_id, v_uid;
  end if;

  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'encaissements') then
    execute 'delete from public.encaissements where document_id = $1 and user_id = $2' using p_document_id, v_uid;
  end if;

  update public.documents
  set document_origine_id = null
  where document_origine_id = p_document_id and user_id = v_uid;

  delete from public.documents
  where id = p_document_id and user_id = v_uid;

  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then
    raise exception 'Suppression bloquée en base de données (vérifiez les triggers DELETE sur documents).';
  end if;

  return jsonb_build_object(
    'deleted', true,
    'document_id', p_document_id,
    'compteur_docs_vie', v_compteur_final
  );
end;
$$;

grant execute on function public.supprimer_document_utilisateur(uuid) to authenticated;

-- 7. RPC sécurisée de suppression définitive d'un client (conserve ses documents existants)
create or replace function public.supprimer_client_utilisateur(p_client_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_deleted integer := 0;
begin
  if v_uid is null then
    raise exception 'Utilisateur non authentifié.';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found then
    raise exception 'Profil introuvable.';
  end if;

  if v_profile.statut_compte <> 'Actif' then
    raise exception 'Compte en lecture seule ou suspendu.';
  end if;

  if v_profile.plan_abonnement <> 'Gratuit'
     and v_profile.date_fin_abonnement is not null
     and v_profile.date_fin_abonnement < current_date then
    raise exception 'Abonnement expiré : compte en lecture seule.';
  end if;

  -- La cascade FK documents_client_id_fkey ON DELETE SET NULL détache les documents
  -- automatiquement (pg_trigger_depth() > 1) sans enfreindre le verrouillage.
  delete from public.clients
  where id = p_client_id and user_id = v_uid;

  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then
    raise exception 'Client introuvable ou suppression bloquée en base de données.';
  end if;

  return jsonb_build_object(
    'deleted', true,
    'client_id', p_client_id
  );
end;
$$;

grant execute on function public.supprimer_client_utilisateur(uuid) to authenticated;

-- Recharge le schéma PostgREST immédiatement pour rendre les nouvelles RPC disponibles
notify pgrst, 'reload schema';
