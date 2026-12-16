/** ISO 3166-1 alpha-2 codes of European countries. Russia and Turkey are left out (they span two continents). */
const EUROPE = new Set([
  'AD', 'AL', 'AT', 'BA', 'BE', 'BG', 'BY', 'CH', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FO', 'FR', 'GB',
  'GI', 'GR', 'HR', 'HU', 'IE', 'IS', 'IT', 'LI', 'LT', 'LU', 'LV', 'MC', 'MD', 'ME', 'MK', 'MT', 'NL', 'NO',
  'PL', 'PT', 'RO', 'RS', 'SE', 'SI', 'SK', 'SM', 'UA', 'VA', 'XK',
]);

const SOUTH_AMERICA = new Set(['AR', 'BO', 'BR', 'CL', 'CO', 'EC', 'GY', 'PE', 'PY', 'SR', 'UY', 'VE']);
const NORTH_AMERICA = new Set(['US', 'CA', 'MX']);

export type Region = 'Europe' | 'South America' | 'North America' | 'Other';

export function regionOf(countryCode: string | undefined): Region {
  const c = countryCode?.toUpperCase();
  if (!c) return 'Other';
  if (EUROPE.has(c)) return 'Europe';
  if (SOUTH_AMERICA.has(c)) return 'South America';
  if (NORTH_AMERICA.has(c)) return 'North America';
  return 'Other';
}
