import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../src/services/aiService.js', () => ({ generateStructured: vi.fn(), isProviderConfigured: vi.fn(() => true) }));
vi.mock('../../src/enrichment/engines.js', () => ({ claudeCodeAvailable: vi.fn(() => true), runClaudeCode: vi.fn() }));

const { generateStructured, isProviderConfigured } = await import('../../src/services/aiService.js');
const { claudeCodeAvailable, runClaudeCode } = await import('../../src/enrichment/engines.js');
const { buildPairPrompt, resolvePicks, pairFromCellar, pairMenu, sommelierEngine } = await import('../../src/sommelier/cellarPairing.js');

const cave = [
  { id: 'uuid-chablis', name: 'Chablis', producer: 'Alpha', vintage: 2021, type: 'WHITE', region: 'Bourgogne', grapeVarieties: ['Chardonnay'], inventoryCount: 2, aromaProfile: ['citron'], sensoryProfile: { body: 40, acidity: 85, tannin: 0, sweetness: 0 } },
  { id: 'uuid-vide', name: 'Épuisé', type: 'WHITE', inventoryCount: 0 },
  { id: 'uuid-cahors', name: 'Cahors', vintage: 2016, type: 'RED', region: 'Sud-Ouest', inventoryCount: 1 },
];
const pick = (wine_id) => ({ wine_id, reason: 'r', service_temp_c: 10, decant_minutes: null });
const answer = { rationale: 'Plat iodé.', safe: pick('1'), personal: pick('2'), creative: null, global_advice: 'Frais.', alternatives: [] };

beforeEach(() => {
  vi.clearAllMocks();
  claudeCodeAvailable.mockReturnValue(true);
  isProviderConfigured.mockReturnValue(true);
  runClaudeCode.mockResolvedValue({ data: answer });
  generateStructured.mockResolvedValue({ data: answer, provider: 'gemini' });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllEnvs());

describe('buildPairPrompt', () => {
  it('présente toute la cave en stock, sous des numéros courts, sans les vins épuisés', () => {
    const { user, inStock } = buildPairPrompt({ inventory: cave, dish: 'Huîtres' });
    expect(inStock.map((w) => w.id)).toEqual(['uuid-chablis', 'uuid-cahors']);
    expect(user).toMatch(/^1 \| Alpha Chablis 2021 \|/m);
    expect(user).toMatch(/^2 \| Cahors 2016 \|/m);
    expect(user).toContain('Plat : Huîtres');
    expect(user).not.toMatch(/uuid-|Épuisé/);
  });
  it('transmet les accords aimés et ceux qui ont déplu', () => {
    const { user } = buildPairPrompt({ inventory: cave, dish: 'x', userFeedback: [
      { rating: 'UP', dish: 'Choucroute', wine_label: 'Riesling 2020' }, { rating: 'DOWN', dish: 'Poulet', wine_label: 'Cahors 2016' }] });
    expect(user).toMatch(/A aimé.*Choucroute.*Riesling 2020/);
    expect(user).toMatch(/N'a pas aimé.*Poulet.*Cahors 2016/);
  });
});

describe('resolvePicks', () => {
  const inStock = [cave[0], cave[2]];
  it('retrouve les vrais identifiants', () => {
    expect(resolvePicks(answer, inStock)).toMatchObject({ safe: { wine_id: 'uuid-chablis' }, personal: { wine_id: 'uuid-cahors' }, creative: null });
  });
  it('écarte un numéro inconnu et un vin déjà choisi', () => {
    const r = resolvePicks({ ...answer, personal: pick('1'), creative: pick('99'), alternatives: [{ wine_id: '1', reason: 'déjà' }, { wine_id: '2', reason: 'oui' }] }, inStock);
    expect(r).toMatchObject({ safe: { wine_id: 'uuid-chablis' }, personal: null, creative: null, alternatives: [{ wine_id: 'uuid-cahors', reason: 'oui' }] });
  });
});

describe('pairFromCellar', () => {
  it('passe par l’abonnement, sans outil et sous le délai du proxy', async () => {
    const r = await pairFromCellar({ inventory: cave, dish: 'Huîtres' });
    expect(r).toMatchObject({ engine: 'claude-code', criteria: { rationale: 'Plat iodé.' }, cave_size: 2, picks: { safe: { wine_id: 'uuid-chablis' } } });
    expect(runClaudeCode.mock.calls[0][1]).toMatchObject({ webTools: false, task: 'pair' });
    expect(runClaudeCode.mock.calls[0][1].timeoutMs).toBeLessThan(45_000);
    expect(generateStructured).not.toHaveBeenCalled();
  });
  it('abonnement en panne ou à sa limite : même demande par l’API', async () => {
    runClaudeCode.mockRejectedValue(new Error("You've hit your session limit"));
    const r = await pairFromCellar({ inventory: cave, dish: 'Huîtres' });
    expect(r.engine).toBe('gemini');
    expect(generateStructured.mock.calls[0][0]).toBe('pair');
    expect(generateStructured.mock.calls[0][1].user).toBe(runClaudeCode.mock.calls[0][0]);
  });
  it('réponse sans aucun vin valide : l’API prend le relais', async () => {
    runClaudeCode.mockResolvedValue({ data: { ...answer, safe: pick('99'), personal: null } });
    expect((await pairFromCellar({ inventory: cave, dish: 'Huîtres' })).engine).toBe('gemini');
  });
  it('aucun repli configuré : l’erreur de l’abonnement remonte', async () => {
    isProviderConfigured.mockReturnValue(false);
    runClaudeCode.mockRejectedValue(new Error('limite'));
    await expect(pairFromCellar({ inventory: cave, dish: 'x' })).rejects.toThrow('limite');
  });
  it('respecte les contraintes (couleur) avant de lire la cave', async () => {
    await pairFromCellar({ inventory: cave, dish: 'x', constraints: { types: ['RED'] } });
    expect(runClaudeCode.mock.calls[0][0]).toContain('Cahors');
    expect(runClaudeCode.mock.calls[0][0]).not.toContain('Chablis');
  });
  it('aucun vin après contraintes : réponse claire, sans appel IA', async () => {
    const r = await pairFromCellar({ inventory: cave, dish: 'x', constraints: { types: ['ROSE'] } });
    expect(r).toMatchObject({ no_match: true, picks: { safe: null, alternatives: [] } });
    expect(runClaudeCode).not.toHaveBeenCalled();
  });
});

describe('applyConstraints — prix', () => {
  it('écarte les vins payés plus cher, garde ceux sans prix', async () => {
    const { applyConstraints } = await import('../../src/sommelier/constraints.js');
    const wines = [{ id: 'cher', avgPurchasePrice: 80 }, { id: 'ok', avgPurchasePrice: 15 }, { id: 'inconnu', avgPurchasePrice: null }];
    expect(applyConstraints(wines, { maxPrice: 20 }).map((w) => w.id)).toEqual(['ok', 'inconnu']);
  });
});

describe('resolvePicks — alternatives', () => {
  it('cinq au plus, sans doublon ; absentes : tableau vide', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ id: `w${i + 1}` }));
    const alternatives = ['2', '2', '3', '4', '5', '6', '7'].map((n) => ({ wine_id: n, reason: n }));
    expect(resolvePicks({ safe: pick('1'), alternatives }, many).alternatives.map((a) => a.wine_id)).toEqual(['w2', 'w3', 'w4', 'w5', 'w6']);
    expect(resolvePicks({ safe: pick('1') }, many).alternatives).toEqual([]);
  });
});

describe('pairMenu', () => {
  it('le vin retenu pour un plat n’est pas reproposé au suivant', async () => {
    const r = await pairMenu({ inventory: cave, dishes: ['Huîtres', 'Cassoulet'] });
    expect(r.courses.map((c) => [c.dish, c.picks.safe.wine_id])).toEqual([['Huîtres', 'uuid-chablis'], ['Cassoulet', 'uuid-cahors']]);
  });
});

describe('sommelierEngine', () => {
  it('auto : abonnement s’il est prêt, sinon API ; réglable', () => {
    expect(sommelierEngine()).toBe('claude-code');
    claudeCodeAvailable.mockReturnValue(false);
    expect(sommelierEngine()).toBe('api');
    claudeCodeAvailable.mockReturnValue(true);
    vi.stubEnv('SOMMELIER_ENGINE', 'api');
    expect(sommelierEngine()).toBe('api');
  });
});
