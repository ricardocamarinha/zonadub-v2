/**
 * Geocodificação de endereço via Nominatim/OpenStreetMap (sem chave).
 * Usada quando o flyer é de um local que não está cadastrado no mapa:
 * o endereço vira lat/lng do pin temporário do evento.
 * Em produção, o ideal é geocodificar na Cloud Function (cache + limite
 * de uso do Nominatim) — ver README.
 */

export interface GeocodeResult {
  lat: number;
  lng: number;
  displayName: string;
}

export class GeocodeError extends Error {
  readonly reason: 'not-found' | 'network';
  constructor(reason: 'not-found' | 'network', message: string) {
    super(message);
    this.reason = reason;
  }
}

interface NominatimItem {
  lat?: string;
  lon?: string;
  display_name?: string;
}

async function searchOnce(query: string): Promise<GeocodeResult | null> {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '1');
  url.searchParams.set('countrycodes', 'br');
  url.searchParams.set('q', query);

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      headers: { Accept: 'application/json', 'Accept-Language': 'pt-BR' },
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new GeocodeError(
      'network',
      'Não consegui buscar o endereço agora. Confira a conexão e tente de novo.',
    );
  }
  if (!response.ok) {
    throw new GeocodeError(
      'network',
      'Não consegui buscar o endereço agora. Tente de novo em instantes.',
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new GeocodeError('network', 'Não consegui buscar o endereço agora. Tente de novo.');
  }

  const first = Array.isArray(data) ? (data[0] as NominatimItem | undefined) : undefined;
  const lat = first?.lat ? Number(first.lat) : NaN;
  const lng = first?.lon ? Number(first.lon) : NaN;
  if (!first || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng, displayName: first.display_name ?? query };
}

/**
 * Busca o endereço com tentativas de reserva: o Nominatim às vezes não
 * acha com "s/n" ou com o bairro junto, então tenta variações mais
 * simples antes de desistir. Nunca devolve coordenada inventada.
 */
export async function geocodeAddress(address: string, neighborhood: string): Promise<GeocodeResult> {
  const clean = address.replace(/\bs\/n\b/gi, '').replace(/\s+/g, ' ').replace(/,\s*$/, '').trim();
  const attempts = [
    `${address.trim()}, ${neighborhood.trim()}, São Paulo - SP, Brasil`,
    `${clean}, ${neighborhood.trim()}, São Paulo - SP, Brasil`,
    `${clean}, São Paulo - SP, Brasil`,
    `${clean}, Brasil`,
  ].filter((query, index, all) => all.indexOf(query) === index);

  for (let i = 0; i < attempts.length; i++) {
    if (i > 0) {
      // Política de uso do Nominatim: no máximo 1 requisição por segundo.
      await new Promise((resolve) => window.setTimeout(resolve, 1100));
    }
    const result = await searchOnce(attempts[i]);
    if (result) return result;
  }
  throw new GeocodeError(
    'not-found',
    'Não achei esse endereço no mapa. Confira rua, número e bairro e tente de novo.',
  );
}
