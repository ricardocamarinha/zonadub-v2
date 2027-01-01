import { useApp } from '../app/store';
import { flyerPriceLabel } from '../lib/format';
import { lightImageUrl } from '../lib/media';
import type { Flyer } from '../types';
import { ExpandIcon, MapPinIcon, SendIcon } from './icons';

export function flyerBackground(flyer: Flyer): string {
  return `linear-gradient(165deg, hsl(${flyer.hue} 65% 34%), hsl(${(flyer.hue + 80) % 360} 70% 16%) 70%)`;
}

/**
 * Linha de ações do flyer: "Ver no mapa" e, ao lado, o botão lateral no
 * mesmo estilo dele — ampliar no card da Home (`onExpand`) ou enviar
 * (aviãozinho, o mesmo dos posts) no flyer ampliado e no card
 * compartilhado (`showSend`) — 90% / 10% na mesma linha. Enviar é dentro
 * do ZonaDub: abre o seletor de pessoa/coletivo, igual ao Enviar dos posts.
 */
export function FlyerActions({
  flyer,
  onMap,
  onShare,
  onExpand,
  showSend = true,
}: {
  flyer: Flyer;
  onMap?: () => void;
  onShare?: () => void;
  onExpand?: () => void;
  showSend?: boolean;
}) {
  const { goToFlyer, setSendTarget } = useApp();
  return (
    <div className="flyer-actions">
      <button
        type="button"
        className="btn btn--light flyer-map-btn"
        onClick={onMap ?? (() => goToFlyer(flyer))}
      >
        <MapPinIcon size={17} /> Ver no mapa
      </button>
      {onExpand && (
        <button
          type="button"
          className="btn btn--light flyer-expand-action-btn"
          onClick={onExpand}
          aria-label={`Ampliar flyer ${flyer.title}`}
          title="Ampliar flyer"
        >
          <ExpandIcon size={19} />
        </button>
      )}
      {showSend && (
        <button
          type="button"
          className="btn btn--light flyer-send-btn"
          onClick={onShare ?? (() => setSendTarget({ kind: 'flyer', id: flyer.id }))}
          aria-label={`Enviar ${flyer.title} para pessoa ou coletivo`}
          title="Enviar"
        >
          <SendIcon size={19} />
        </button>
      )}
    </div>
  );
}

/**
 * Card compacto do flyer compartilhado: vai na conversa (mensagem) e no
 * feed do coletivo (post). Arte/miniatura, título, dia/horário, local,
 * entrada e a linha Ver no mapa / enviar.
 */
export function SharedFlyerCard({ flyer }: { flyer: Flyer }) {
  return (
    <div className="shared-flyer">
      <div
        className="shared-flyer-art"
        style={flyer.imageUrl ? undefined : { background: flyerBackground(flyer) }}
        aria-hidden="true"
      >
        <img decoding="async"
          className={flyer.imageUrl ? undefined : 'shared-flyer-logo'}
          src={lightImageUrl(flyer.imageUrl, 600) ?? '/assets/logo-zonadub.webp'}
          alt=""
          loading="lazy"
        />
      </div>
      <div className="shared-flyer-info">
        <strong>{flyer.title}</strong>
        <span>
          {flyer.dateLabel} • {flyer.timeLabel}
        </span>
        <span>
          {flyer.venueName} — {flyer.neighborhood} • {flyer.zone}
        </span>
        <span className="flyer-price">{flyerPriceLabel(flyer)}</span>
        <FlyerActions flyer={flyer} />
      </div>
    </div>
  );
}
