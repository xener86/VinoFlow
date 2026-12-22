// Producteurs écrits de plusieurs façons : rapprochement tolérant (accents,
// casse, « Domaine/Domaines/Château », articles, coquille, nom tronqué).
// Une proposition seulement : l'utilisateur valide chaque regroupement.

interface HasProducer { id: string; producer?: string | null; inventoryCount?: number }
export interface Spelling { name: string; ids: string[] }
export interface ProducerGroup { key: string; suggested: string; spellings: Spelling[] }

const TITLES = new Set(['domaine', 'domaines', 'chateau', 'chateaux', 'maison', 'champagne', 'dom', 'ch']);
const ARTICLES = new Set(['de', 'du', 'des', 'd', 'la', 'le', 'les', 'l']);

const tokens = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

const forms = (name: string) => {
  const all = tokens(name);
  const untitled = all.length > 1 && TITLES.has(all[0]) ? all.slice(1) : all;
  let core = untitled;
  while (core.length > 1 && ARTICLES.has(core[0])) core = core.slice(1);
  return { core, key: core.join(' '), glued: untitled.join('') };
};
type Forms = ReturnType<typeof forms>;

/** Une seule lettre ajoutée, retirée ou changée. */
const oneTypo = (a: string, b: string) => {
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 8) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
};

const truncated = (a: string[], b: string[]) => {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 2 && short.join('').length >= 10 && short.every((t, i) => t === long[i]);
};

const same = (a: Forms, b: Forms) =>
  a.key === b.key || a.glued === b.glued || oneTypo(a.key, b.key) || truncated(a.core, b.core);

const accents = (s: string) => (s.normalize('NFD').match(/[\u0300-\u036f]/g) || []).length;
const capitals = (s: string) => (s.match(/\b[A-ZÀ-Þ]/g) || []).length;
// Une lettre d'écart : la plus courte (l'autre est une coquille) ; sinon la plus complète.
const lengths = (a: string, b: string) => (Math.abs(a.length - b.length) === 1 ? a.length - b.length : b.length - a.length);
const best = (a: Spelling, b: Spelling) =>
  b.ids.length - a.ids.length || accents(b.name) - accents(a.name) || capitals(b.name) - capitals(a.name) || lengths(a.name, b.name);

const spellingsOf = (wines: HasProducer[]) => {
  const map = new Map<string, Spelling>();
  for (const w of wines) {
    const name = w.producer?.trim();
    if (!name) continue;
    if (!map.has(name)) map.set(name, { name, ids: [] });
    map.get(name)!.ids.push(w.id);
  }
  return [...map.values()].map(s => ({ ...s, forms: forms(s.name) })).filter(s => s.forms.key);
};

export const groupProducers = (wines: HasProducer[], dismissed: string[] = []): ProducerGroup[] => {
  const groups: ReturnType<typeof spellingsOf>[] = [];
  for (const s of spellingsOf(wines)) {
    const matching = groups.filter(g => g.some(x => same(x.forms, s.forms)));
    const merged = [...matching.flat(), s];
    for (const g of matching) groups.splice(groups.indexOf(g), 1);
    groups.push(merged);
  }
  return groups.filter(g => g.length > 1).map(g => {
    const spellings = g.map(({ name, ids }) => ({ name, ids })).sort(best);
    // La clé nomme les orthographes : une nouvelle variante fait réapparaître un groupe écarté.
    return { key: spellings.map(s => s.name).sort().join(' | '), suggested: spellings[0].name, spellings };
  }).filter(g => !dismissed.includes(g.key)).sort((a, b) => a.suggested.localeCompare(b.suggested, 'fr'));
};

/** Nom déjà utilisé en cave pour ce producteur, s'il diffère de la saisie. */
export const knownProducer = (typed: string, wines: HasProducer[]): string | null => {
  const f = forms(typed.trim());
  if (f.key.length < 4) return null;
  const known = spellingsOf(wines).filter(s => s.forms.key === f.key || s.forms.glued === f.glued || oneTypo(s.forms.key, f.key)).sort(best);
  return known.length && !known.some(s => s.name === typed.trim() && s.ids.length === known[0].ids.length) && known[0].name !== typed.trim() ? known[0].name : null;
};
