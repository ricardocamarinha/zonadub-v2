import { lightImageUrl } from '../lib/media';

interface VinylDiscProps {
  /** Capa da música; com capa, ela aparece redonda no lugar do vinil. */
  coverUrl?: string;
  /** Cor do miolo do vinil quando não há capa. */
  hue?: number;
  size?: number;
  spinning?: boolean;
}

/**
 * Disco da música fixada: capa redonda quando a música tem capa,
 * senão um vinil preto com sulcos e miolo colorido. Gira tocando.
 */
export function VinylDisc({ coverUrl, hue = 140, size = 34, spinning = false }: VinylDiscProps) {
  return (
    <span
      className={`vinyl-disc${coverUrl ? ' has-cover' : ''}${spinning ? ' is-spinning' : ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {coverUrl ? (
        <img loading="lazy" decoding="async" src={lightImageUrl(coverUrl, 200)} alt="" />
      ) : (
        <svg viewBox="0 0 48 48" width={size} height={size}>
          <circle cx="24" cy="24" r="23" fill="#111" />
          <circle cx="24" cy="24" r="19" fill="none" stroke="#2e2e2e" strokeWidth="1.4" />
          <circle cx="24" cy="24" r="15.5" fill="none" stroke="#262626" strokeWidth="1.4" />
          <circle cx="24" cy="24" r="12" fill="none" stroke="#2e2e2e" strokeWidth="1.4" />
          <path
            d="M10 16a16 16 0 0 1 8-6"
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="24" cy="24" r="8.5" fill={`hsl(${hue} 70% 42%)`} />
          <circle cx="24" cy="24" r="2.1" fill="#0b0f0c" stroke="rgba(255,255,255,0.65)" />
        </svg>
      )}
    </span>
  );
}
