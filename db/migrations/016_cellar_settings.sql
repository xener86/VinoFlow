-- Réglages du foyer (la cave est commune à tous les comptes) : une ligne par clé.
-- Première clé : « owned_glasses », les verres Riedel Veloce possédés.
CREATE TABLE IF NOT EXISTS cellar_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
