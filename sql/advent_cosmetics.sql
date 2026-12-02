/* ─────────────────────────────────────────────────────────────────
 *  COSMÉTIQUES DE L'AVENT DANS LE CHAT
 *  Projet Supabase : rdtvftclctwfqtpkbzlf
 *
 *  Le cosmétique porté (chapeau, couronne, cadre…) est enregistré sur le
 *  compte (user_metadata.mc_prefs) : les autres membres ne peuvent donc pas
 *  le lire. On en garde une copie avec chaque message du chat global, dans
 *  la colonne « cosmetic » — juste l'identifiant de la récompense (par ex.
 *  « cosmetic-santa »). Le site dessine le cosmétique à partir de son propre
 *  catalogue : un identifiant inconnu n'affiche rien, et rien d'autre n'est
 *  stocké ni interprété.
 *
 *  Tant que ce script n'est pas exécuté, le site continue de fonctionner :
 *  il renvoie le message sans la colonne (les cosmétiques apparaissent
 *  seulement sur ses propres messages). Après exécution, les nouveaux
 *  messages portent le cosmétique de leur auteur, visible par tous.
 *
 *  Idempotent : rejouable sans risque.
 * ───────────────────────────────────────────────────────────────── */

alter table public.global_chat
  add column if not exists cosmetic text;

comment on column public.global_chat.cosmetic is
  'Identifiant du cosmétique de l''avent porté par l''auteur au moment de l''envoi (ex. cosmetic-santa).';


/* ── VÉRIFICATION ── */

-- Doit lister la colonne « cosmetic » (type text).
select column_name, data_type
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'global_chat'
 order by ordinal_position;

-- La lecture publique doit continuer de fonctionner.
select count(*) as messages_lisibles from public.global_chat;
