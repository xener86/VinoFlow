-- « Mettre au propre » : appellations proposées par la recherche web (jamais
-- écrites sur la fiche sans validation) et journal des corrections, pour annuler.

CREATE TABLE IF NOT EXISTS appellation_suggestions (
  wine_id uuid PRIMARY KEY REFERENCES wines(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('FOUND', 'NONE', 'ERROR')),
  appellation text,
  verified boolean NOT NULL DEFAULT false, -- la phrase citée figure dans la page
  url text,
  quote text,
  note text,
  searched_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tidy_log (
  id bigserial PRIMARY KEY,
  field text NOT NULL CHECK (field IN ('appellation', 'producer')),
  changes jsonb NOT NULL, -- [{ id, from, to }]
  user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  reverted_at timestamptz
);
