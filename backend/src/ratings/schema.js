// Sortie structurée de la passe « notes » (Claude Code et API).
import { schemaHelpers } from '../sommelier/schemas.js';
import { AWARDS, SOURCE_KEYS } from './sources.js';

const { str, int, num, nullable, arr, enumOf, obj } = schemaHelpers;

export const RATINGS_SCHEMA = obj({
  status: enumOf('FOUND', 'NOT_FOUND'),
  ratings: arr(obj({
    source: enumOf(...SOURCE_KEYS),
    source_name: str,
    score: nullable(num),
    scale_max: nullable(num),
    award: nullable(enumOf(...AWARDS)),
    edition: nullable(int),
    rated_vintage: nullable(int),
    url: str,
    quote: str,
  })),
  searches: arr(str),
  note: str,
});
