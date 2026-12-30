/*
# JOTALI — Étape 3 : Fonction RPC de validation d'abonnement manuel
À exécuter dans le SQL Editor de Supabase (les tables profiles, demandes_abonnement
et parametres_plateforme existent déjà — aucune table n'est recréée).

Règles de transition appliquées sur public.profiles :
1. Renouvellement anticipé ou passage Mensuel -> Annuel sur le même plan (ou depuis Gratuit/expiré) :
   ajoute +30 jours (Mensuel) ou +365 jours (Annuel) à la suite de date_fin_abonnement
   si elle est dans le futur, sinon à partir d'aujourd'hui.
2. Passage Pro -> Business :
   activation immédiate de 'Business' pour +30j ou +365j, en ajoutant à la fin les jours
   Pro restants non consommés (greatest(date_fin_abonnement - current_date, 0)).
3. Passage Business -> Pro alors que Business est encore actif :
   conserve 'Business' actif jusqu'à sa date_fin_abonnement et programme
   plan_suivant = 'Pro' et date_fin_plan_suivant (+30j ou +365j après la fin de Business).
*/

create or replace function public.valider_demande_abonnement(p_demande_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_demande public.demandes_abonnement%rowtype;
  v_profile public.profiles%rowtype;
  v_jours integer;
  v_jours_restants integer;
  v_base date;
  v_nouvelle_fin date;
  v_fin_suivante date;
begin
  if not public.is_super_admin() then
    raise exception 'Accès refusé : action réservée au super-administrateur.';
  end if;

  select * into v_demande
  from public.demandes_abonnement
  where id = p_demande_id
  for update;

  if not found then
    raise exception 'Demande introuvable.';
  end if;

  if v_demande.statut <> 'En_attente' then
    raise exception 'Cette demande a déjà été traitée (statut : %).', v_demande.statut;
  end if;

  select * into v_profile
  from public.profiles
  where id = v_demande.user_id
  for update;

  if not found then
    raise exception 'Profil abonné introuvable.';
  end if;

  v_jours := case when v_demande.periodicite = 'Annuel' then 365 else 30 end;

  if v_profile.plan_abonnement = 'Business'
     and v_demande.plan_choisi = 'Pro'
     and v_profile.date_fin_abonnement is not null
     and v_profile.date_fin_abonnement > current_date then
    -- Rétrogradation différée Business -> Pro sans jour perdu
    v_base := greatest(coalesce(v_profile.date_fin_plan_suivant, v_profile.date_fin_abonnement), v_profile.date_fin_abonnement);
    v_fin_suivante := v_base + v_jours;

    update public.profiles
    set plan_suivant = 'Pro',
        date_fin_plan_suivant = v_fin_suivante,
        statut_compte = 'Actif'
    where id = v_profile.id;

  elsif v_profile.plan_abonnement = 'Pro'
        and v_demande.plan_choisi = 'Business' then
    -- Passage Pro -> Business : activation immédiate + report des jours Pro restants
    v_jours_restants := greatest(coalesce(v_profile.date_fin_abonnement, current_date) - current_date, 0);
    v_nouvelle_fin := current_date + v_jours + v_jours_restants;

    update public.profiles
    set plan_abonnement = 'Business',
        statut_compte = 'Actif',
        date_fin_abonnement = v_nouvelle_fin,
        plan_suivant = null,
        date_fin_plan_suivant = null
    where id = v_profile.id;

  else
    -- Renouvellement même plan, passage Mensuel -> Annuel, ou upgrade depuis Gratuit/expiré
    v_base := greatest(coalesce(v_profile.date_fin_abonnement, current_date), current_date);
    v_nouvelle_fin := v_base + v_jours;

    update public.profiles
    set plan_abonnement = v_demande.plan_choisi,
        statut_compte = 'Actif',
        date_fin_abonnement = v_nouvelle_fin,
        plan_suivant = null,
        date_fin_plan_suivant = null
    where id = v_profile.id;
  end if;

  update public.demandes_abonnement
  set statut = 'Validee',
      motif_refus = null
  where id = v_demande.id;

  select * into v_profile from public.profiles where id = v_demande.user_id;

  return jsonb_build_object(
    'demande_id', v_demande.id,
    'user_id', v_profile.id,
    'plan_abonnement', v_profile.plan_abonnement,
    'date_fin_abonnement', v_profile.date_fin_abonnement,
    'plan_suivant', v_profile.plan_suivant,
    'date_fin_plan_suivant', v_profile.date_fin_plan_suivant,
    'statut_compte', v_profile.statut_compte
  );
end;
$$;

grant execute on function public.valider_demande_abonnement(uuid) to authenticated;
