/*
# Jotali — Schéma Étape 1 (profiles, entreprises, clients, documents)

1. Nouvelles tables
- `profiles` : profil utilisateur (numéro WhatsApp unique, rôle, plan d'abonnement, statut du compte, compteur de documents à vie).
- `entreprises` : fiche entreprise de l'utilisateur (nom, slogan, adresse, téléphone, NINEA/RC, logo, cachet, couleur des PDF, TVA, infos de paiement, pied de page). Une seule par utilisateur.
- `clients` : clients de l'utilisateur (nom, téléphone WhatsApp, adresse/ville, notes).
- `documents` : devis, factures et reçus (type, modèle PDF, statut, dates, lignes d'articles en JSON, montants entiers en FCFA, montant payé, reste à payer calculé automatiquement, code public pour le partage).

2. Sécurité
- RLS activée sur les 4 tables.
- Politiques « _own » : chaque utilisateur ne voit et ne modifie que ses propres lignes (auth.uid()).
- Bucket de stockage public « logos » : lecture publique, écriture limitée au dossier du nom de l'identifiant de l'utilisateur.
- Fonction publique `get_document_public(p_code_public)` : renvoie un document validé (non brouillon) avec son entreprise et son client, sans connexion, ainsi que l'indication d'affichage de la mention « Créé avec Jotali » (plan Gratuit).

3. Automatismes (déclencheur `handle_document_lifecycle`)
- Numérotation automatique à la sortie du statut Brouillon : DEV-AAAA-NNN, FAC-AAAA-NNN, REC-AAAA-NNN.
- Limite de 5 documents à vie pour le plan Gratuit.
- Verrouillage du contenu (lignes, montants, client, numéro) après validation.

4. Droits d'accès (Data API)
- GRANT SELECT/INSERT/UPDATE/DELETE sur les 4 tables au rôle authenticated, conformément aux politiques RLS ci-dessus.
*/

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  whatsapp text unique not null,
  role text not null default 'user' check (role in ('user', 'super_admin')),
  plan_abonnement text not null default 'Gratuit' check (plan_abonnement in ('Gratuit', 'Pro', 'Business')),
  statut_compte text not null default 'Actif' check (statut_compte in ('Actif', 'Lecture_Seule', 'Suspendu')),
  date_fin_abonnement date,
  plan_suivant text check (plan_suivant in ('Pro', 'Business')),
  date_fin_plan_suivant date,
  compteur_docs_vie integer not null default 0 check (compteur_docs_vie >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.entreprises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references public.profiles(id) on delete cascade,
  nom_entreprise text not null default '',
  slogan_activite text default '',
  adresse text default '',
  telephone_whatsapp text default '',
  ninea_rc text default '',
  logo_url text default '',
  cachet_url text default '',
  couleur_pdf text not null default '#0F172A' check (couleur_pdf in ('#0F172A', '#C2410C')),
  tva_active boolean not null default false,
  infos_paiement_client text default '',
  pied_de_page text default 'Merci pour votre confiance.',
  created_at timestamptz not null default now()
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  nom_client text not null,
  tel_whatsapp text not null,
  adresse_ville text default '',
  notes text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  document_origine_id uuid references public.documents(id) on delete set null,
  code_public text unique not null default substr(md5(random()::text), 1, 10),
  numero_document text,
  type_document text not null check (type_document in ('Devis', 'Facture', 'Recu')),
  modele_pdf text not null default 'Moderne' check (modele_pdf in ('Classique', 'Moderne', 'Minimaliste', 'Luxe')),
  statut text not null default 'Brouillon' check (statut in ('Brouillon', 'Envoye', 'Accepte', 'Paye', 'Annule')),
  date_emission date not null default current_date,
  date_echeance date,
  lignes_items jsonb not null default '[]'::jsonb,
  sous_total_ht numeric(12,0) not null default 0,
  montant_tva numeric(12,0) not null default 0,
  montant_total numeric(12,0) not null default 0 check (montant_total >= 0),
  montant_paye numeric(12,0) not null default 0 check (montant_paye >= 0),
  reste_a_payer numeric(12,0) generated always as (greatest(montant_total - montant_paye, 0)) stored,
  notes_client text default '',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.entreprises enable row level security;
alter table public.clients enable row level security;
alter table public.documents enable row level security;

create policy "profiles_own" on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy "entreprises_own" on public.entreprises for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "clients_own" on public.clients for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "documents_own" on public.documents for all using (user_id = auth.uid()) with check (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.entreprises TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clients TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.documents TO authenticated;

create or replace function public.handle_document_lifecycle()
returns trigger language plpgsql security definer as $$
declare
  v_plan text;
  v_compteur int;
  v_prefixe text;
  v_annee text;
  v_seq int;
begin
  if (tg_op = 'INSERT' and new.statut <> 'Brouillon')
     or (tg_op = 'UPDATE' and old.statut = 'Brouillon' and new.statut <> 'Brouillon') then
    select plan_abonnement, compteur_docs_vie into v_plan, v_compteur from public.profiles where id = new.user_id for update;
    if v_plan = 'Gratuit' and v_compteur >= 5 then
      raise exception 'Limite de 5 documents gratuits à vie atteinte.';
    end if;
    v_prefixe := case new.type_document when 'Devis' then 'DEV' when 'Facture' then 'FAC' else 'REC' end;
    v_annee := to_char(coalesce(new.date_emission, current_date), 'YYYY');
    select count(*) + 1 into v_seq from public.documents
    where user_id = new.user_id and type_document = new.type_document and numero_document is not null and to_char(date_emission, 'YYYY') = v_annee;
    new.numero_document := v_prefixe || '-' || v_annee || '-' || lpad(v_seq::text, 3, '0');
    update public.profiles set compteur_docs_vie = compteur_docs_vie + 1 where id = new.user_id;
  end if;

  if tg_op = 'UPDATE' and old.statut <> 'Brouillon' then
    if new.lignes_items is distinct from old.lignes_items or new.montant_total is distinct from old.montant_total
       or new.client_id is distinct from old.client_id or new.numero_document is distinct from old.numero_document then
      raise exception 'Document verrouillé après validation.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_document_lifecycle on public.documents;
create trigger trg_document_lifecycle before insert or update on public.documents
for each row execute function public.handle_document_lifecycle();

create or replace function public.get_document_public(p_code_public text)
returns jsonb language plpgsql security definer stable as $$
declare v_result jsonb;
begin
  select jsonb_build_object(
    'document', to_jsonb(d.*),
    'entreprise', to_jsonb(e.*),
    'client', to_jsonb(c.*),
    'afficher_mention_jotali', (p.plan_abonnement = 'Gratuit')
  ) into v_result
  from public.documents d
  join public.profiles p on p.id = d.user_id
  left join public.entreprises e on e.user_id = d.user_id
  left join public.clients c on c.id = d.client_id
  where d.code_public = p_code_public and d.statut <> 'Brouillon';
  return v_result;
end;
$$;

insert into storage.buckets (id, name, public) values ('logos', 'logos', true) on conflict (id) do nothing;

drop policy if exists "logos_read" on storage.objects;
create policy "logos_read" on storage.objects for select using (bucket_id = 'logos');
drop policy if exists "logos_write" on storage.objects;
create policy "logos_write" on storage.objects for all using (bucket_id = 'logos' and auth.uid()::text = (storage.foldername(name))[1]);
