-- Historique des recherches d'accord (propre au compte, comme les discussions).

CREATE TABLE IF NOT EXISTS sommelier_searches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    dish text NOT NULL,
    dish_normalized text NOT NULL,
    source text NOT NULL CHECK (source IN ('ia', 'immediat')), -- accord IA ou bouteilles préparées la nuit
    wines jsonb NOT NULL DEFAULT '[]',      -- vins proposés, nom figé : [{ slot, wineId, label }]
    pairing jsonb,                          -- accord IA complet (picks, rationale, cave_size), pour le rouvrir sans IA
    created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sommelier_searches_user ON sommelier_searches (user_id, created_at DESC);

-- Reprise des accords encore présents dans le cache, que le prochain accord
-- purgerait (setResultCache). Le cache ne connaît que le plat en minuscules.
INSERT INTO sommelier_searches (user_id, dish, dish_normalized, source, wines, pairing, created_at)
SELECT c.user_id,
       upper(left(c.dish_normalized, 1)) || substr(c.dish_normalized, 2),
       c.dish_normalized,
       'ia',
       COALESCE((
         SELECT jsonb_agg(jsonb_build_object(
                  'slot', s.slot,
                  'wineId', w.id,
                  'label', concat_ws(' ', w.producer, w.name, NULLIF(w.vintage, 0))) ORDER BY s.rank)
           FROM (VALUES ('safe', 1), ('personal', 2), ('creative', 3)) AS s(slot, rank)
           JOIN wines w ON w.id::text = c.payload->'picks'->s.slot->>'wine_id'
       ), '[]'::jsonb),
       jsonb_build_object(
         'picks', c.payload->'picks',
         'rationale', c.payload->'criteria'->'rationale',
         'cave_size', c.payload->'cave_size'),
       c.created_at
  FROM pairing_cache c
 WHERE c.user_id IS NOT NULL
   AND c.cave_hash IS NOT NULL
   AND c.created_at IS NOT NULL
   AND jsonb_typeof(c.payload->'picks') = 'object'
   AND NOT EXISTS (
     SELECT 1 FROM sommelier_searches h
      WHERE h.user_id = c.user_id AND h.dish_normalized = c.dish_normalized AND h.created_at = c.created_at);
