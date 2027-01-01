import { useApp } from '../app/store';
import { Avatar } from './Avatar';
import { ImageIcon, MusicIcon, TextIcon, TicketIcon, VideoIcon } from './icons';

/**
 * Área de criar publicação (avatar + Texto/Foto/Vídeo/Tune/Flyer, sem input).
 * Fica na Home abaixo dos Flyers da Semana e no próprio perfil (aba Posts).
 */
export function CreateBar() {
  const { me, setCreateKind } = useApp();
  if (!me) return null;
  return (
    <section aria-label="Criar publicação" className="create-bar">
      <Avatar name={me.name} hue={me.bannerHue} photoUrl={me.photoUrl} size={38} />
      <div className="composer-actions" role="group" aria-label="Criar publicação">
        <button type="button" className="create-action" onClick={() => setCreateKind('text')}>
          <TextIcon size={19} /> Texto
        </button>
        <button type="button" className="create-action" onClick={() => setCreateKind('photo')}>
          <ImageIcon size={19} /> Foto
        </button>
        <button type="button" className="create-action" onClick={() => setCreateKind('video')}>
          <VideoIcon size={19} /> Vídeo
        </button>
        <button type="button" className="create-action" onClick={() => setCreateKind('tune')}>
          <MusicIcon size={19} /> Tune
        </button>
        <button type="button" className="create-action" onClick={() => setCreateKind('flyer')}>
          <TicketIcon size={19} /> Flyer
        </button>
      </div>
    </section>
  );
}
