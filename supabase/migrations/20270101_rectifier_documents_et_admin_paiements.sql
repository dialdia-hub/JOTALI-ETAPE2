/*
# JOTALI — Rectification de documents validés + RLS paiements admin

À exécuter dans le SQL Editor de Supabase (idempotent).
Permet :
1. De rectifier un document validé non annulé (client, dates, lignes, montants, modèle, notes)
   via la fonction RPC sécurisée `public.rectifier_document_utilisateur(...)` sans changer
   son numéro, son lien public ni le compteur des 5 documents gratuits.
2. De garantir que le super_admin peut enregistrer des paiements manuels dans
   `public.demandes_abonnement` (pour que le Total encaissé se mette toujours à jour).
*/

-- 1. Met à jour le trigger de cycle de vie : autorise la rectification via la RPC dédiée
--    (et empêche toujours le retour en Brouillon ou le changement de numéro / type / quota)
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

    insert into public.historique_docs_valides (user_id, document_id, type_document, numero_document, annee, sequence_num)
    values (new.user_id, new.id, new.type_document, new.numero_document, v_annee, v_seq)
    on conflict (document_id) where document_id is not null do nothing;

    update public.profiles
    set compteur_docs_vie = v_total_valides + 1
    where id = new.user_id;
  end if;

  if tg_op = 'UPDATE' and old.statut <> 'Brouillon' then
    if new.statut = 'Brouillon' then
      raise exception 'Un document validé ne peut pas repasser en brouillon.';
    end if;

    if new.numero_document is distinct from old.numero_document
       or new.type_document is distinct from old.type_document
       or new.user_id is distinct from old.user_id then
      raise exception 'Document verrouillé : le numéro et le type ne peuvent pas être modifiés.';
    end if;
  end if;

  return new;
end;
$$;

-- 2. RPC sécurisée pour rectifier un document validé non annulé
create or replace function public.rectifier_document_utilisateur(
  p_document_id uuid,
  p_client_id uuid,
  p_date_emission date,
  p_date_echeance date,
  p_modele_pdf text,
  p_lignes_items jsonb,
  p_sous_total_ht numeric,
  p_montant_tva numeric,
  p_montant_total numeric,
  p_montant_paye numeric,
  p_notes_client text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_doc public.documents%rowtype;
  v_paye numeric(12,0);
begin
  if v_uid is null then
    raise exception 'Utilisateur non authentifié.';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found or v_profile.statut_compte <> 'Actif' then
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

  if v_doc.statut = 'Annule' then
    raise exception 'Un document annulé ne peut pas être rectifié.';
  end if;

  if p_client_id is not null and not exists (
    select 1 from public.clients where id = p_client_id and user_id = v_uid
  ) then
    raise exception 'Client introuvable.';
  end if;

  if p_modele_pdf not in ('Classique', 'Moderne', 'Minimaliste', 'Luxe') then
    raise exception 'Modèle PDF invalide.';
  end if;

  if coalesce(p_montant_total, 0) < 0 then
    raise exception 'Montant total invalide.';
  end if;

  v_paye := greatest(least(round(coalesce(p_montant_paye, 0)), round(coalesce(p_montant_total, 0))), 0);

  update public.documents
  set client_id = p_client_id,
      date_emission = coalesce(p_date_emission, date_emission),
      date_echeance = p_date_echeance,
      modele_pdf = p_modele_pdf,
      lignes_items = coalesce(p_lignes_items, '[]'::jsonb),
      sous_total_ht = round(coalesce(p_sous_total_ht, 0)),
      montant_tva = round(coalesce(p_montant_tva, 0)),
      montant_total = round(coalesce(p_montant_total, 0)),
      montant_paye = v_paye,
      notes_client = coalesce(p_notes_client, '')
  where id = p_document_id and user_id = v_uid;

  return jsonb_build_object('updated', true, 'document_id', p_document_id);
end;
$$;

grant execute on function public.rectifier_document_utilisateur(
  uuid, uuid, date, date, text, jsonb, numeric, numeric, numeric, numeric, text
) to authenticated;

-- 3. Politique RLS super_admin pour enregistrer des paiements manuels dans demandes_abonnement
grant select, insert, update on public.demandes_abonnement to authenticated;

drop policy if exists "demandes_admin_insert" on public.demandes_abonnement;
create policy "demandes_admin_insert" on public.demandes_abonnement
  for insert to authenticated
  with check (public.is_super_admin());

notify pgrst, 'reload schema';
