-- ETC or physique Amundi (FR0013416716) : même part cotée à Paris, Milan et
-- Xetra. Yahoo ne renvoie plus de cotation Paris valide (GOLD.PA s'arrête en
-- octobre 2023), mais GLDA.DE fournit deux ans de clôtures EUR du produit
-- lui-même. Aucune approximation : pas de reference_symbol ni de reference_note.
begin;
set local lock_timeout = '5s';

-- GOLD/SGE (FRSGE001BQW9) reste au registre, inactif : les relevés archivés qui
-- le portent restent lisibles et validés. Aucun cours ne lui est réattribué.
insert into public.market_instruments(symbol, google_code, isin, name, currency, provider, active)
values ('GLDA.DE', 'XETRA:GLDA', 'FR0013416716', 'Amundi Physical Gold ETC C', 'EUR', 'yahoo', true)
on conflict (symbol) do update set
  google_code = excluded.google_code,
  isin = excluded.isin,
  name = excluded.name,
  currency = excluded.currency,
  provider = excluded.provider,
  active = excluded.active,
  reference_symbol = null,
  reference_note = null;

commit;
