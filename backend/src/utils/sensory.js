// Profil sensoriel ramené sur 100 à la lecture. Les fiches créées avant le
// printemps 2026 sont notées sur 5 (alcool parfois en degrés) ; les suivantes
// sur 100. Sans conversion, un rouge puissant (corps 4) passe pour de l'eau.
const NOTES = ['body', 'acidity', 'tannin', 'sweetness'];
const ON_FIVE_MAX = 5;

// Degré d'alcool → 0-100 : 8 % = 0, 16 % et plus = 100.
const degreesOn100 = (abv) => Math.min(100, Math.round(((abv - 8) / 8) * 100));

export const sensoryOn100 = (profile) => {
  if (!profile || typeof profile !== 'object') return profile ?? null;
  const values = NOTES.map((k) => profile[k]).filter((v) => typeof v === 'number');
  if (!values.length || Math.max(...values) > ON_FIVE_MAX || Math.max(...values) === 0) return profile;
  const out = { ...profile };
  for (const k of NOTES) if (typeof out[k] === 'number') out[k] = Math.round(out[k] * 20);
  if (typeof out.alcohol === 'number') out.alcohol = out.alcohol <= ON_FIVE_MAX ? Math.round(out.alcohol * 20) : out.alcohol <= 25 ? degreesOn100(out.alcohol) : out.alcohol;
  return out;
};
