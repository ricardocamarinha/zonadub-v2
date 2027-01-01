import { useState } from 'react';
import { useApp } from '../../app/store';
import { PlusIcon, XIcon } from '../../components/icons';
import { FlyerActions, flyerBackground } from '../../components/FlyerCard';
import { PostCard } from '../../components/PostCard';
import { CreateBar } from '../../components/CreateBar';
import { flyerPriceLabel } from '../../lib/format';
import { lightImageUrl } from '../../lib/media';
import type { Flyer, Zone } from '../../types';

const ZONE_FILTERS: ('Todas as zonas' | Zone)[] = [
  'Todas as zonas',
  'Centro',
  'Zona Sul',
  'Zona Leste',
  'Zona Oeste',
  'Zona Norte',
];

function FlyerCard({ flyer, onExpand }: { flyer: Flyer; onExpand: (flyer: Flyer) => void }) {
  const { goToFlyer } = useApp();
  return (
    <article
      className="flyer-card"
      style={flyer.imageUrl ? undefined : { background: flyerBackground(flyer) }}
    >
      {flyer.imageUrl ? (
        <img
          className="flyer-photo"
          src={lightImageUrl(flyer.imageUrl, 900)}
          alt=""
          loading="lazy"
        />
      ) : (
        <div className="flyer-art" aria-hidden="true">
          <img src="/assets/logo-zonadub.webp" alt="" loading="lazy" />
        </div>
      )}
      {/* Véu escuro desfocado: dá ênfase ao texto sem esconder a arte. */}
      <div className="flyer-veil" aria-hidden="true" />
      <div className="flyer-info">
        <h3>{flyer.title}</h3>
        <p>
          {flyer.dateLabel} • {flyer.timeLabel}
        </p>
        <p>
          {flyer.venueName} — {flyer.neighborhood} • {flyer.zone}
        </p>
        <p className="flyer-price">{flyerPriceLabel(flyer)}</p>
        {/* No card da Home não tem enviar: só no flyer ampliado. Ampliar
            fica ao lado do "Ver no mapa", no mesmo estilo dele. */}
        <FlyerActions
          flyer={flyer}
          onMap={() => goToFlyer(flyer)}
          onExpand={() => onExpand(flyer)}
          showSend={false}
        />
      </div>
    </article>
  );
}

/** Flyer inteiro em tela cheia, sem corte. Fecha no X ou tocando fora. */
function FlyerLightbox({ flyer, onClose }: { flyer: Flyer; onClose: () => void }) {
  const { goToFlyer, setSendTarget } = useApp();
  return (
    <div className="flyer-lightbox" role="dialog" aria-modal="true" aria-label={flyer.title}>
      <button
        type="button"
        className="flyer-lightbox-backdrop"
        onClick={onClose}
        aria-label="Fechar flyer"
      />
      <figure className="flyer-lightbox-card">
        <div
          className="flyer-lightbox-art"
          style={flyer.imageUrl ? undefined : { background: flyerBackground(flyer) }}
        >
          {flyer.imageUrl ? (
            <img
              loading="lazy"
              decoding="async"
              src={lightImageUrl(flyer.imageUrl, 1200)}
              alt={`Flyer ${flyer.title}`}
            />
          ) : (
            <img
              loading="lazy"
              decoding="async"
              className="flyer-lightbox-logo"
              src="/assets/logo-zonadub.webp"
              alt={`Flyer ${flyer.title}`}
            />
          )}
        </div>
        <figcaption className="flyer-lightbox-info">
          <strong>{flyer.title}</strong>
          <span>
            {flyer.dateLabel} • {flyer.timeLabel} — {flyer.venueName}, {flyer.neighborhood} •{' '}
            {flyer.zone}
          </span>
          <span className="flyer-price">{flyerPriceLabel(flyer)}</span>
          <FlyerActions
            flyer={flyer}
            onMap={() => {
              onClose();
              goToFlyer(flyer);
            }}
            onShare={() => {
              onClose();
              setSendTarget({ kind: 'flyer', id: flyer.id });
            }}
          />
        </figcaption>
      </figure>
      <button type="button" className="flyer-lightbox-close" onClick={onClose} aria-label="Fechar">
        <XIcon size={22} />
      </button>
    </div>
  );
}

export function HomePage() {
  const { flyers, posts, blocked, setCreateKind } = useApp();
  const [zone, setZone] = useState<(typeof ZONE_FILTERS)[number]>('Todas as zonas');
  const [expandedFlyer, setExpandedFlyer] = useState<Flyer | null>(null);
  const visibleFlyers = flyers.filter((f) => zone === 'Todas as zonas' || f.zone === zone);
  const feed = posts.filter((p) => !blocked.has(p.authorUid));

  return (
    <div className="page page--home">
      <section aria-label="Flyers da semana">
        <div className="flyers-heading">
          <h1>Flyers da semana</h1>
          <p className="flyers-subtitle">Onde tem sound system em SP</p>
        </div>
        <div className="zone-filters" role="tablist" aria-label="Filtrar flyers por zona">
          {ZONE_FILTERS.map((z) => (
            <button
              key={z}
              type="button"
              role="tab"
              aria-selected={zone === z}
              className={`zone-btn${zone === z ? ' is-active' : ''}`}
              onClick={() => setZone(z)}
            >
              {z}
            </button>
          ))}
        </div>
        {/* Zona vazia: aviso verde com atalho discreto para publicar
            (mesmo fluxo do botão Flyer da área de criar, com créditos). */}
        {visibleFlyers.length > 0 ? (
          <div className="flyer-carousel">
            {visibleFlyers.map((flyer) => (
              <FlyerCard key={flyer.id} flyer={flyer} onExpand={setExpandedFlyer} />
            ))}
          </div>
        ) : (
          <div className="flyer-zone-empty" role="status">
            <div className="flyer-zone-empty-text">
              <p className="flyer-zone-empty-title">
                {zone === 'Todas as zonas'
                  ? 'Aguardando flyers dessa semana'
                  : 'Aguardando flyers dessa zona'}
              </p>
              <button
                type="button"
                className="flyer-zone-empty-link"
                onClick={() => setCreateKind('flyer')}
              >
                Publique o flyer do seu evento
              </button>
            </div>
            <button
              type="button"
              className="flyer-zone-empty-add"
              aria-label="Publicar flyer do seu evento"
              onClick={() => setCreateKind('flyer')}
            >
              <PlusIcon size={22} />
            </button>
          </div>
        )}
      </section>

      {/* Área de criar nos dois lugares: aqui abaixo dos flyers, com a
          risquinha divisória logo abaixo dela, antes do feed, e no
          próprio perfil (aba Posts), também com a risquinha abaixo. */}
      <CreateBar dividerBelow />
      <section aria-label="Feed da cena">
        {feed.map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
      </section>

      {expandedFlyer && (
        <FlyerLightbox flyer={expandedFlyer} onClose={() => setExpandedFlyer(null)} />
      )}
    </div>
  );
}
