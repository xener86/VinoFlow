/**
 * Contraintes de l'utilisateur sur les vins proposables :
 *   { maxPrice: 30, types: ['RED'], regions: ['Bordeaux'] }
 */
export const applyConstraints = (wines, constraints) => {
  return wines.filter(w => {
    if (constraints.types && Array.isArray(constraints.types) && constraints.types.length > 0) {
      if (!constraints.types.includes(w.type)) return false;
    }
    if (constraints.regions && Array.isArray(constraints.regions) && constraints.regions.length > 0) {
      const r = (w.region || '').toLowerCase();
      if (!constraints.regions.some(target => r.includes(String(target).toLowerCase()))) return false;
    }
    if (constraints.maxPrice && Number(constraints.maxPrice) > 0) {
      // Prix d'achat inconnu : le vin reste proposable.
      if (w.avgPurchasePrice != null && w.avgPurchasePrice > Number(constraints.maxPrice)) return false;
    }
    return true;
  });
};
