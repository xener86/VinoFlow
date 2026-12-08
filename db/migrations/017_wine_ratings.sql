-- Notes des guides, médailles de concours et notes de critiques, par vin.
-- Une ligne par distinction : jamais inventée, chacune garde sa source (URL et
-- phrase de la page qui contient la note, vérifiée par le serveur) ou vient
-- d'une saisie (USER). Une recherche ne supprime jamais une note déjà trouvée :
-- une page peut disparaître, la distinction reste vraie.

CREATE TABLE IF NOT EXISTS wine_ratings (
  id bigserial PRIMARY KEY,
  wine_id uuid NOT NULL REFERENCES wines(id) ON DELETE CASCADE,
  -- GUIDE (Hachette…) | CONCOURS (médaille) | CRITIQUE (Parker…, souvent cité par un caviste)
  kind text NOT NULL CHECK (kind IN ('GUIDE', 'CONCOURS', 'CRITIQUE')),
  source text NOT NULL,            -- clé du catalogue (ratings/sources.js) : hachette, cga, parker…
  source_label text NOT NULL,      -- « Guide Hachette des Vins », « Concours Général Agricole »…
  score numeric(5,1),              -- étoiles ou points ; NULL pour une médaille seule
  scale_max numeric(5,1),          -- 3 (étoiles Hachette), 20, 100 ; NULL pour une médaille seule
  award text,                      -- COUP_DE_COEUR, OR, ARGENT, BRONZE, PLATINE, GRAND_OR…
  label text NOT NULL,             -- forme lisible : « 2 étoiles », « Médaille d'or », « 93/100 »
  edition integer,                 -- année de l'édition du guide ou du concours (si la page la donne)
  rated_vintage integer,           -- millésime noté (NULL : non précisé par la source)
  exact_vintage boolean NOT NULL DEFAULT false,
  url text,
  quote text,                      -- phrase de la page qui contient la note (jamais le commentaire du guide)
  cited_by text,                   -- domaine qui cite une note de critique (deuxième main)
  origin text NOT NULL CHECK (origin IN ('AI', 'USER')),
  engine text,
  dedupe_key text NOT NULL,
  hidden boolean NOT NULL DEFAULT false, -- note écartée à la main : n'est plus affichée ni reprise
  found_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS wine_ratings_dedupe_idx ON wine_ratings (wine_id, dedupe_key);
CREATE INDEX IF NOT EXISTS wine_ratings_wine_idx ON wine_ratings (wine_id);

-- OK (au moins une note) | NONE (rien de vérifié) | ERROR (échec du moteur)
ALTER TABLE wines ADD COLUMN IF NOT EXISTS ratings_status text;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS ratings_checked_at timestamptz;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS ratings_next_check_at timestamptz;
