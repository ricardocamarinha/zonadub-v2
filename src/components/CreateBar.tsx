import { useApp } from '../app/store';
import { Avatar } from './Avatar';
import { ImageIcon, MusicIcon, TextIcon, TicketIcon } from './icons';

/**
 * Área de criar publicação (avatar + Texto/Foto/Tune/Flyer, sem input).
 * Fica na Home abaixo dos Flyers da Semana, no próprio perfil (aba Posts) e
 * dentro de um coletivo do qual a pessoa é membro — nesse caso, com
 * `coletivoId`, o que for criado posta no coletivo.
 */
export function CreateBar({
  coletivoId,
  dividerAbove = false,
}: {
  coletivoId?: string;
  /** Risquinha divisória acima da área de criar (Home e coletivo). */
  dividerAbove?: boolean;
}) {
  const { me, setCreateKind } = useApp();
  if (!me) return null;
  const open = (kind: 'text' | 'photo' | 'tune' | 'flyer') =>
    setCreateKind(kind, coletivoId ?? null);
  return (
    <>
      {dividerAbove && <div className="create-divider" aria-hidden="true" />}
      <section aria-label="Criar publicação" className="create-bar">
        <Avatar name={me.name} hue={me.bannerHue} photoUrl={me.photoUrl} size={38} />
        <div className="composer-actions" role="group" aria-label="Criar publicação">
          <button type="button" className="create-action" onClick={() => open('text')}>
            <TextIcon size={17} /> Texto
          </button>
          <button type="button" className="create-action" onClick={() => open('photo')}>
            <ImageIcon size={17} /> Foto
          </button>
          <button type="button" className="create-action" onClick={() => open('tune')}>
            <MusicIcon size={17} /> Tune
          </button>
          <button type="button" className="create-action" onClick={() => open('flyer')}>
            <TicketIcon size={17} /> Flyer
          </button>
        </div>
      </section>
    </>
  );
}
