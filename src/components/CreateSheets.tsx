import { useEffect, useRef, useState } from 'react';
import { nextId, useApp, type CreateKind } from '../app/store';
import { CREDITS_PER_AD, FLYER_COST_CREDITS } from '../services/ads/ads';
import { eventDateLabel, eventTimeLabel, eventWindow } from '../lib/flyerEvent';
import { GeocodeError, geocodeAddress } from '../lib/geocode';
import type { Flyer, Zone } from '../types';
import { Sheet } from './Sheet';
import { UploadArea } from './UploadArea';
import { uploadMedia, uploadLimitError } from '../lib/upload';
import { embeddedCoverFile } from '../lib/audioCover';
import { formatTime } from '../lib/format';
import { VinylDisc } from './VinylDisc';
import { VertenteChip, VertentePicker } from './Vertente';
import type { Vertente } from '../lib/vertentes';
import { ImageIcon, PauseIcon, PlayIcon } from './icons';
import { claimAudioFocus, registerAudioFocus } from '../lib/audio';

/** Mídia sobe pelo Cloudinary. */
const uploadFile = uploadMedia;

const ZONES: Zone[] = ['Centro', 'Zona Sul', 'Zona Leste', 'Zona Oeste', 'Zona Norte'];

/** Data padrão do flyer: próximo sábado (YYYY-MM-DD local). */
function nextSaturdayValue(): string {
  const date = new Date();
  const add = (6 - date.getDay() + 7) % 7 || 7;
  date.setDate(date.getDate() + add);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Anúncio premiado simulado até ligar AdMob/AdSense + confirmação no servidor. */
export function SimulatedAd({ onReward, onClose }: { onReward: () => void; onClose: () => void }) {
  const [seconds, setSeconds] = useState(5);
  const rewardedRef = useRef(false);
  useEffect(() => {
    if (seconds <= 0) return;
    const id = window.setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [seconds]);
  return (
    <div className="ad-overlay" role="dialog" aria-modal="true" aria-label="Anúncio premiado">
      <div className="ad-card">
        <span className="ad-badge">Anúncio • vale +{CREDITS_PER_AD} créditos</span>
        <div className="ad-art" aria-hidden="true">
          <img loading="lazy" decoding="async" src="/assets/logo-zonadub.webp" alt="" />
        </div>
        <h2>Seu anúncio aqui</h2>
        <p>
          {seconds > 0 ? `A recompensa libera em ${seconds}s…` : 'Pronto! Você ganhou os créditos.'}
        </p>
        <button
          type="button"
          className="btn btn--primary btn--block"
          disabled={seconds > 0}
          onClick={() => {
            if (rewardedRef.current) return;
            rewardedRef.current = true;
            onReward();
            onClose();
          }}
        >
          {seconds > 0 ? `Aguarde ${seconds}s` : `Receber +${CREDITS_PER_AD} créditos`}
        </button>
      </div>
    </div>
  );
}

export function CreateSheets() {
  const {
    createKind,
    createColetivoId,
    setCreateKind,
    composerDraft,
    setComposerDraft,
    me,
    coletivos,
    venues,
    addPost,
    addFlyer,
    addColetivo,
    earnCredits,
    spendCredits,
    showToast,
    setPublishing,
    setTab,
    openColetivo,
  } = useApp();
  const [adOpen, setAdOpen] = useState(false);
  const [pendingFlyer, setPendingFlyer] = useState<Flyer | null>(null);
  // Anti-duplo-clique: trava síncrona (ref) + botão desabilitado. Apertar
  // Publicar várias vezes publica uma vez só.
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const flyerRewardRef = useRef(false);
  const createKindRef = useRef(createKind);
  createKindRef.current = createKind;
  const beginSubmit = (): boolean => {
    if (submittingRef.current) return false;
    submittingRef.current = true;
    setSubmitting(true);
    return true;
  };
  const endSubmit = () => {
    submittingRef.current = false;
    setSubmitting(false);
  };
  /**
   * Publicar fecha a folha na hora: compressão/upload seguem em segundo
   * plano com a barrinha abaixo do header e o post entra sozinho quando
   * termina. Se der erro, avisa e reabre a folha com tudo preenchido —
   * nada se perde.
   */
  type PublishProgress = (label: string, percent: number) => void;
  const uploadBg = async (
    progress: PublishProgress,
    label: string,
    folder: 'photos' | 'videos' | 'tunes',
    file: File,
    compress = false,
    from = 0,
    to = 100,
  ): Promise<string> =>
    uploadFile(me!.uid, folder, file, compress, (percent, stage) =>
      progress(
        stage === 'compress' ? 'Comprimindo música pra ficar leve' : label,
        from + (percent / 100) * (to - from),
      ),
    );
  const runPublish = (
    reopenKind: CreateKind,
    task: (progress: PublishProgress) => Promise<string>,
    clear: () => void,
  ) => {
    if (!beginSubmit()) {
      showToast('Espera a publicação anterior terminar.');
      return;
    }
    const targetColetivoId = createColetivoId;
    close();
    setPublishing({ label: 'Publicando…', percent: 4 });
    void (async () => {
      try {
        const message = await task((label, percent) =>
          setPublishing({ label, percent: Math.max(4, Math.min(99, percent)) }),
        );
        setPublishing({ label: 'Publicado!', percent: 100 });
        // Só limpa se a pessoa não abriu o criar de novo e já digitou outra coisa.
        if (createKindRef.current === null) clear();
        showToast(message);
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Não consegui publicar. Tenta de novo.');
        setCreateKind(reopenKind, targetColetivoId);
      } finally {
        window.setTimeout(() => setPublishing(null), 450);
        endSubmit();
      }
    })();
  };
  /** Arquivo escolhido fica local (prévia por object URL); sobe ao publicar. */
  function pickLocalFile<T extends { url: string }>(
    set: React.Dispatch<React.SetStateAction<T | null>>,
    build: (file: File, url: string) => T,
  ) {
    return (file: File) => {
      const limitError = uploadLimitError(file);
      if (limitError) {
        showToast(limitError);
        return;
      }
      set((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return build(file, URL.createObjectURL(file));
      });
    };
  }
  function removeLocalFile<T extends { url: string }>(
    set: React.Dispatch<React.SetStateAction<T | null>>,
  ) {
    return () =>
      set((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return null;
      });
  }

  // post
  const [postText, setPostText] = useState('');
  const [postColetivo, setPostColetivo] = useState('');
  const [postMedia, setPostMedia] = useState<{
    name: string;
    url: string;
    size: number;
    type: string;
    file: File;
  } | null>(null);
  // tune
  const [tuneTitle, setTuneTitle] = useState('');
  const [tuneCaption, setTuneCaption] = useState('');
  const [tuneFile, setTuneFile] = useState<File | null>(null);
  // Capa local (embutida no arquivo ou escolhida no preview): sobe ao postar.
  const [tuneCover, setTuneCover] = useState<{ file: File; url: string } | null>(null);
  const [tuneDuration, setTuneDuration] = useState(0);
  const [tuneVertente, setTuneVertente] = useState<Vertente | null>(null);
  const tuneCoverInputRef = useRef<HTMLInputElement | null>(null);
  // Preview da tune: play/pausa do arquivo escolhido, antes de postar.
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewTime, setPreviewTime] = useState(0);
  const setCoverFile = (file: File | null) =>
    setTuneCover((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return file ? { file, url: URL.createObjectURL(file) } : null;
    });
  // flyer
  const [flyerTitle, setFlyerTitle] = useState('');
  const [flyerDate, setFlyerDate] = useState(nextSaturdayValue);
  const [flyerStartTime, setFlyerStartTime] = useState('22:00');
  const [flyerEndTime, setFlyerEndTime] = useState('04:00');
  const [locationMode, setLocationMode] = useState<'venue' | 'address'>('venue');
  const [flyerVenueId, setFlyerVenueId] = useState(venues[0]?.id ?? '');
  const [customVenueName, setCustomVenueName] = useState('');
  const [customAddress, setCustomAddress] = useState('');
  const [customNeighborhood, setCustomNeighborhood] = useState('');
  const [customZone, setCustomZone] = useState<Zone>('Zona Leste');
  const [geocoding, setGeocoding] = useState(false);
  const [flyerError, setFlyerError] = useState<string | null>(null);
  const [priceKind, setPriceKind] = useState<'free-all-night' | 'free-until' | 'paid'>(
    'free-until',
  );
  const [freeUntil, setFreeUntil] = useState('00h');
  const [afterPrice, setAfterPrice] = useState(5);
  const [paidPrice, setPaidPrice] = useState(15);
  const [flyerImage, setFlyerImage] = useState<{
    name: string;
    url: string;
    size: number;
    file: File;
  } | null>(null);
  // coletivo
  const [coletivoName, setColetivoName] = useState('');
  const [coletivoDesc, setColetivoDesc] = useState('');
  const [coletivoPhoto, setColetivoPhoto] = useState<{
    name: string;
    url: string;
    size: number;
    file: File;
  } | null>(null);
  const [coletivoBanner, setColetivoBanner] = useState<{
    name: string;
    url: string;
    size: number;
    file: File;
  } | null>(null);

  // Texto digitado no input da Home já entra preenchido no compositor.
  useEffect(() => {
    if (createKind === 'text') setPostText(composerDraft);
  }, [createKind, composerDraft]);

  // Áudio do preview: nasce com o arquivo, morre ao trocar/remover/fechar.
  useEffect(() => {
    setPreviewPlaying(false);
    setPreviewTime(0);
    if (!tuneFile || createKind !== 'tune') {
      previewAudioRef.current = null;
      return;
    }
    const url = URL.createObjectURL(tuneFile);
    const audio = new Audio(url);
    audio.preload = 'metadata';
    previewAudioRef.current = audio;
    const onTime = () => setPreviewTime(audio.currentTime);
    const onEnded = () => {
      setPreviewPlaying(false);
      setPreviewTime(0);
    };
    const onMeta = () => {
      if (Number.isFinite(audio.duration)) setTuneDuration(audio.duration);
    };
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('loadedmetadata', onMeta);
    const unregister = registerAudioFocus('tune-preview', 'tune-preview', () => {
      audio.pause();
      setPreviewPlaying(false);
    });
    return () => {
      unregister();
      audio.pause();
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('loadedmetadata', onMeta);
      URL.revokeObjectURL(url);
      if (previewAudioRef.current === audio) previewAudioRef.current = null;
    };
  }, [tuneFile, createKind]);

  const togglePreview = () => {
    const audio = previewAudioRef.current;
    if (!audio) return;
    if (previewPlaying) {
      audio.pause();
      setPreviewPlaying(false);
    } else {
      claimAudioFocus('tune-preview');
      void audio
        .play()
        .then(() => setPreviewPlaying(true))
        .catch(() => showToast('Não consegui tocar esse arquivo.'));
    }
  };

  if (!createKind) return null;
  const close = () => setCreateKind(null);

  if (!me) {
    return (
      <Sheet title="Criar" onClose={close}>
        <p>Entre para continuar.</p>
        <button
          type="button"
          className="btn btn--primary btn--block"
          onClick={() => {
            close();
            setTab('profile');
          }}
        >
          Ir para o Perfil
        </button>
      </Sheet>
    );
  }

  const tabs: { kind: 'text' | 'photo' | 'tune' | 'flyer'; label: string }[] = [
    { kind: 'text', label: 'Texto' },
    { kind: 'photo', label: 'Foto' },
    { kind: 'tune', label: 'Tune' },
    { kind: 'flyer', label: 'Flyer' },
  ];

  /** Publica o flyer já pronto; devolve a mensagem de sucesso. */
  const publishFlyer = (flyer: Flyer, coletivoId: string | null): string => {
    addFlyer(flyer);
    if (coletivoId) {
      // Criado de dentro do coletivo: o flyer também entra como post do grupo
      // e a pessoa fica no coletivo vendo o post.
      addPost({
        id: nextId('post'),
        authorUid: me.uid,
        kind: 'flyer',
        text: '',
        flyer,
        coletivoId,
        createdLabel: 'agora',
        likeCount: 0,
        likedByMe: false,
        repostCount: 0,
        repostedByMe: false,
        savedByMe: false,
        comments: [],
        sentToColetivo: true,
      });
      return 'Flyer publicado no coletivo!';
    }
    return 'Flyer publicado nos Flyers da Semana!';
  };

  const buildFlyer = (imageUrl?: string, coords?: { lat: number; lng: number }): Flyer | null => {
    const window = eventWindow(flyerDate, flyerStartTime, flyerEndTime);
    if (!window) return null;
    const price =
      priceKind === 'free-all-night'
        ? ({ kind: 'free-all-night' } as const)
        : priceKind === 'free-until'
          ? ({ kind: 'free-until', until: freeUntil, afterPrice } as const)
          : ({ kind: 'paid', price: paidPrice } as const);
    const base = {
      id: nextId('flyer'),
      title: flyerTitle.trim() || 'Baile de sound system',
      dateLabel: eventDateLabel(window.startsAt),
      timeLabel: eventTimeLabel(window),
      startsAt: window.startsAt.toISOString(),
      endsAt: window.endsAt.toISOString(),
      price,
      imageUrl,
    };
    if (locationMode === 'address') {
      // Local fora do mapa: endereço geocodificado vira pin temporário,
      // que some do mapa no horário final do evento.
      return {
        ...base,
        venueName: customVenueName.trim(),
        neighborhood: customNeighborhood.trim(),
        zone: customZone,
        address: customAddress.trim(),
        lat: coords?.lat,
        lng: coords?.lng,
        hue: me.bannerHue,
      };
    }
    const venue = venues.find((v) => v.id === flyerVenueId) ?? venues[0];
    return {
      ...base,
      venueId: venue.id,
      venueName: venue.name,
      neighborhood: venue.neighborhood,
      zone: venue.zone,
      hue: venue.hue,
    };
  };

  const submitFlyer = async () => {
    setFlyerError(null);
    // Sem créditos: fluxo do anúncio continua na folha (geocodifica e
    // guarda o flyer pendente pra publicar ao receber a recompensa).
    if (me.credits < FLYER_COST_CREDITS) {
      if (!beginSubmit()) return;
      try {
        let coords: { lat: number; lng: number } | undefined;
        if (locationMode === 'address') {
          setGeocoding(true);
          try {
            coords = await geocodeAddress(customAddress, customNeighborhood);
          } catch (error) {
            setFlyerError(
              error instanceof GeocodeError
                ? error.message
                : 'Não consegui buscar o endereço. Confira e tente de novo.',
            );
            return;
          } finally {
            setGeocoding(false);
          }
        }
        const imageUrl = flyerImage
          ? await uploadFile(me.uid, 'photos', flyerImage.file, true)
          : undefined;
        const flyer = buildFlyer(imageUrl, coords);
        if (!flyer) {
          setFlyerError('Confira a data e os horários do evento.');
          return;
        }
        flyerRewardRef.current = false;
        setPendingFlyer(flyer);
        setAdOpen(true);
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Não consegui enviar a arte.');
      } finally {
        endSubmit();
      }
      return;
    }
    // Com créditos: fecha a folha e publica em segundo plano.
    const coletivoId = createColetivoId;
    runPublish(
      'flyer',
      async (progress) => {
        let coords: { lat: number; lng: number } | undefined;
        if (locationMode === 'address') {
          progress('Buscando o endereço no mapa', 10);
          try {
            coords = await geocodeAddress(customAddress, customNeighborhood);
          } catch (error) {
            // Endereço não encontrado/sem rede: avisa, reabre a folha e
            // não publica pin errado nem gasta crédito.
            const message =
              error instanceof GeocodeError
                ? error.message
                : 'Não consegui buscar o endereço. Confira e tente de novo.';
            setFlyerError(message);
            throw new Error(message);
          }
        }
        const imageUrl = flyerImage
          ? await uploadBg(progress, 'Enviando arte', 'photos', flyerImage.file, true, 15, 95)
          : undefined;
        const flyer = buildFlyer(imageUrl, coords);
        if (!flyer) throw new Error('Confira a data e os horários do evento.');
        if (!spendCredits(FLYER_COST_CREDITS)) {
          throw new Error('Créditos insuficientes para publicar o flyer.');
        }
        const message = publishFlyer(flyer, coletivoId);
        if (!coletivoId) setTab('home');
        return message;
      },
      () => {
        setFlyerTitle('');
        removeLocalFile(setFlyerImage)();
      },
    );
  };

  return (
    <>
      <Sheet
        title={
          createKind === 'coletivo'
            ? 'Criar coletivo'
            : createKind === 'post'
              ? 'Novo post'
              : 'Criar'
        }
        onClose={close}
      >
        {createKind !== 'coletivo' && createKind !== 'post' && (
          <div className="segmented" role="tablist" aria-label="Tipo de criação">
            {tabs.map(({ kind, label }) => (
              <button
                key={kind}
                type="button"
                role="tab"
                aria-selected={createKind === kind}
                className={createKind === kind ? 'is-active' : ''}
                disabled={submitting}
                onClick={() => setCreateKind(kind)}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {(createKind === 'text' ||
          createKind === 'photo' ||
          createKind === 'video' ||
          createKind === 'post') && (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              if ((createKind === 'photo' || createKind === 'video') && !postMedia) {
                showToast(
                  createKind === 'photo'
                    ? 'Escolha a foto para publicar.'
                    : 'Escolha o vídeo para publicar.',
                );
                return;
              }
              const kind =
                createKind === 'post'
                  ? postMedia
                    ? postMedia.name.match(/\.(mp4|mov|webm)$/i)
                      ? 'video'
                      : 'photo'
                    : 'text'
                  : createKind;
              const media = postMedia;
              const coletivoId =
                createKind === 'post' ? postColetivo || undefined : createColetivoId || undefined;
              runPublish(
                createKind,
                async (progress) => {
                  const mediaUrl = media
                    ? await uploadBg(
                        progress,
                        kind === 'video' ? 'Enviando vídeo' : 'Enviando foto',
                        kind === 'video' ? 'videos' : 'photos',
                        media.file,
                        kind !== 'video',
                      )
                    : undefined;
                  progress('Publicando…', 97);
                  addPost({
                    id: nextId('post'),
                    authorUid: me.uid,
                    kind,
                    text: postText.trim(),
                    mediaHue: me.bannerHue,
                    mediaLabel: media?.name,
                    mediaUrl,
                    // Criado de dentro de um coletivo posta no coletivo; senão,
                    // vai pro feed do próprio perfil.
                    coletivoId,
                    createdLabel: 'agora',
                    likeCount: 0,
                    viewCount: kind === 'video' ? 0 : undefined,
                    likedByMe: false,
                    repostCount: 0,
                    repostedByMe: false,
                    savedByMe: false,
                    comments: [],
                  });
                  return coletivoId && createKind !== 'post'
                    ? 'Publicado no coletivo!'
                    : 'Publicado no seu perfil!';
                },
                () => {
                  setPostText('');
                  setComposerDraft('');
                  removeLocalFile(setPostMedia)();
                },
              );
            }}
          >
            {(createKind === 'photo' || createKind === 'video' || createKind === 'post') && (
              <div className="upload-field">
                <span>{createKind === 'video' ? 'Vídeo do celular' : 'Foto do celular'}</span>
                <UploadArea
                  accept={
                    createKind === 'video'
                      ? 'video/*'
                      : createKind === 'photo'
                        ? 'image/*'
                        : 'image/*,video/*'
                  }
                  kind={
                    createKind === 'video' ? 'video' : createKind === 'photo' ? 'image' : 'media'
                  }
                  hint={createKind === 'video' ? 'Enviar vídeo' : 'Enviar foto'}
                  file={postMedia}
                  previewUrl={postMedia?.url}
                  onRemove={removeLocalFile(setPostMedia)}
                  onFile={pickLocalFile(setPostMedia, (file, url) => ({
                    name: file.name,
                    url,
                    size: file.size,
                    type: file.type,
                    file,
                  }))}
                />
              </div>
            )}
            <label>
              {createKind === 'text' || createKind === 'post' ? 'Texto' : 'Legenda'}
              <textarea
                value={postText}
                onChange={(e) => setPostText(e.target.value)}
                rows={4}
                required={createKind === 'text' || createKind === 'post'}
                placeholder="O que tá rolando na cena?"
              />
            </label>
            {createKind === 'post' && (
              <label>
                Postar em um coletivo (opcional)
                <select value={postColetivo} onChange={(e) => setPostColetivo(e.target.value)}>
                  <option value="">Meu perfil / feed</option>
                  {coletivos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
              {submitting ? 'Publicando…' : 'Publicar'}
            </button>
          </form>
        )}

        {createKind === 'tune' && (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              const coletivoId = createColetivoId;
              runPublish(
                'tune',
                async (progress) => {
                  const audioUrl = tuneFile
                    ? await uploadBg(
                        progress,
                        'Enviando música',
                        'tunes',
                        tuneFile,
                        false,
                        0,
                        tuneCover ? 85 : 97,
                      )
                    : undefined;
                  const coverUrl = tuneCover
                    ? await uploadBg(
                        progress,
                        'Enviando capa',
                        'photos',
                        tuneCover.file,
                        true,
                        85,
                        97,
                      )
                    : undefined;
                  progress('Publicando…', 97);
                  addPost({
                    id: nextId('post'),
                    authorUid: me.uid,
                    kind: 'tune',
                    text: tuneCaption.trim(),
                    tune: {
                      id: nextId('tune'),
                      title: tuneTitle.trim() || 'Tune sem título',
                      // Sem campo de artista: quem postou assina a tune no card/biblioteca.
                      artist: me.name,
                      durationSec: Math.round(tuneDuration) || 200,
                      seed: Math.floor(Math.random() * 20) + 1,
                      audioUrl,
                      coverHue: me.bannerHue,
                      coverUrl,
                      vertente: tuneVertente ?? undefined,
                    },
                    coletivoId: coletivoId || undefined,
                    createdLabel: 'agora',
                    likeCount: 0,
                    likedByMe: false,
                    repostCount: 0,
                    repostedByMe: false,
                    savedByMe: true,
                    comments: [],
                  });
                  return coletivoId
                    ? 'Tune publicada no coletivo!'
                    : 'Tune publicada no seu perfil!';
                },
                () => {
                  setTuneTitle('');
                  setTuneCaption('');
                  setTuneFile(null);
                  setCoverFile(null);
                  setTuneDuration(0);
                  setTuneVertente(null);
                },
              );
            }}
          >
            <div className="upload-field">
              <span>Arquivo da música</span>
              <UploadArea
                accept="audio/*,.mp3,.wav,.flac,.m4a,.ogg,.aac"
                kind="audio"
                hint="Importar música"
                file={tuneFile}
                onRemove={() => {
                  setTuneFile(null);
                  setCoverFile(null);
                  setTuneDuration(0);
                }}
                onFile={async (file) => {
                  setTuneFile(file);
                  setCoverFile(null);
                  setTuneDuration(0);
                  // Capa/título que já vêm dentro do arquivo (ID3/FLAC).
                  const embedded = await embeddedCoverFile(file);
                  if (embedded.cover) setCoverFile(embedded.cover);
                  if (!tuneTitle) {
                    setTuneTitle(embedded.title || file.name.replace(/\.\w+$/, ''));
                  }
                }}
              />
            </div>
            {tuneFile && <VertentePicker value={tuneVertente} onChange={setTuneVertente} />}
            <label>
              Nome da tune
              <input value={tuneTitle} onChange={(e) => setTuneTitle(e.target.value)} required />
            </label>
            <label>
              Legenda (opcional)
              <textarea
                value={tuneCaption}
                onChange={(e) => setTuneCaption(e.target.value)}
                rows={3}
                placeholder="Conta como foi essa pedrada…"
              />
            </label>
            {tuneFile && (
              <div className="tune-preview" aria-label="Prévia do post">
                <button
                  type="button"
                  className={`tune-preview-cover${tuneCover ? ' has-cover' : ''}`}
                  onClick={() => tuneCoverInputRef.current?.click()}
                  aria-label={tuneCover ? 'Trocar capa do disco' : 'Adicionar capa do disco'}
                >
                  {tuneCover ? (
                    <VinylDisc
                      coverUrl={tuneCover.url}
                      hue={me.bannerHue}
                      size={72}
                      spinning={previewPlaying}
                    />
                  ) : (
                    <>
                      <ImageIcon size={22} />
                      <span>Adicionar capa</span>
                    </>
                  )}
                </button>
                <div className="tune-preview-main">
                  <span className="tune-title-row">
                    <VertenteChip vertente={tuneVertente} />
                    <strong>{tuneTitle.trim() || 'Tune sem título'}</strong>
                  </span>
                  <small>{me.name}</small>
                  <div className="tune-preview-bar" aria-hidden="true">
                    <span
                      style={{
                        width: tuneDuration
                          ? `${Math.min(100, (previewTime / tuneDuration) * 100)}%`
                          : '0%',
                      }}
                    />
                  </div>
                  <div className="tune-preview-times">
                    <button
                      type="button"
                      className="tune-preview-play play-btn"
                      onClick={togglePreview}
                      aria-label={previewPlaying ? 'Pausar prévia' : 'Tocar prévia'}
                    >
                      {previewPlaying ? <PauseIcon size={13} /> : <PlayIcon size={13} />}
                    </button>
                    <span>
                      {formatTime(previewTime)}
                      {tuneDuration ? ` / ${formatTime(tuneDuration)}` : ''}
                    </span>
                  </div>
                  {tuneCaption.trim() && <p>{tuneCaption.trim()}</p>}
                </div>
                <input
                  ref={tuneCoverInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) setCoverFile(file);
                    e.target.value = '';
                  }}
                />
              </div>
            )}
            <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
              {submitting ? 'Publicando…' : 'Postar tune'}
            </button>
          </form>
        )}

        {createKind === 'flyer' && (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void submitFlyer();
            }}
          >
            <p className="credits-line">
              Saldo: <strong>{me.credits} créditos</strong> • custo: {FLYER_COST_CREDITS}
            </p>
            <div className="upload-field">
              <span>Arte do flyer</span>
              <UploadArea
                accept="image/*"
                kind="image"
                hint="Enviar arte do flyer"
                file={flyerImage}
                previewUrl={flyerImage?.url}
                onRemove={removeLocalFile(setFlyerImage)}
                onFile={pickLocalFile(setFlyerImage, (file, url) => ({
                  name: file.name,
                  url,
                  size: file.size,
                  file,
                }))}
              />
            </div>
            <label>
              Título do baile
              <input
                value={flyerTitle}
                onChange={(e) => setFlyerTitle(e.target.value)}
                required
                placeholder="Ex.: Noite de steppers"
              />
            </label>
            <label>
              Dia do evento
              <input
                type="date"
                value={flyerDate}
                onChange={(e) => setFlyerDate(e.target.value)}
                required
              />
            </label>
            <div className="form-row">
              <label>
                Horário de início
                <input
                  type="time"
                  value={flyerStartTime}
                  onChange={(e) => setFlyerStartTime(e.target.value)}
                  required
                />
              </label>
              <label>
                Horário final
                <input
                  type="time"
                  value={flyerEndTime}
                  onChange={(e) => setFlyerEndTime(e.target.value)}
                  required
                />
              </label>
            </div>
            <fieldset>
              <legend>Local do evento</legend>
              <label className="radio-row">
                <input
                  type="radio"
                  name="flyer-location"
                  checked={locationMode === 'venue'}
                  onChange={() => setLocationMode('venue')}
                />
                Local já cadastrado no mapa
              </label>
              <label className="radio-row">
                <input
                  type="radio"
                  name="flyer-location"
                  checked={locationMode === 'address'}
                  onChange={() => setLocationMode('address')}
                />
                Outro endereço (pin temporário no mapa)
              </label>
            </fieldset>
            {locationMode === 'venue' ? (
              <label>
                Local
                <select value={flyerVenueId} onChange={(e) => setFlyerVenueId(e.target.value)}>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} — {v.neighborhood} ({v.zone})
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <label>
                  Nome do local
                  <input
                    value={customVenueName}
                    onChange={(e) => setCustomVenueName(e.target.value)}
                    required
                    placeholder="Ex.: Praça Roosevelt"
                  />
                </label>
                <label>
                  Endereço completo
                  <input
                    value={customAddress}
                    onChange={(e) => setCustomAddress(e.target.value)}
                    required
                    placeholder="Ex.: Av. Paulista, 1000"
                  />
                </label>
                <div className="form-row">
                  <label>
                    Bairro
                    <input
                      value={customNeighborhood}
                      onChange={(e) => setCustomNeighborhood(e.target.value)}
                      required
                      placeholder="Ex.: Consolação"
                    />
                  </label>
                  <label>
                    Zona
                    <select
                      value={customZone}
                      onChange={(e) => setCustomZone(e.target.value as Zone)}
                    >
                      {ZONES.map((z) => (
                        <option key={z}>{z}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="muted form-note">
                  O pin do evento aparece no endereço informado e some do mapa no horário final.
                </p>
              </>
            )}
            {flyerError && (
              <p className="form-error" role="alert">
                {flyerError}
              </p>
            )}
            <fieldset>
              <legend>Entrada</legend>
              <label className="radio-row">
                <input
                  type="radio"
                  name="price"
                  checked={priceKind === 'free-all-night'}
                  onChange={() => setPriceKind('free-all-night')}
                />
                0800 a noite toda
              </label>
              <label className="radio-row">
                <input
                  type="radio"
                  name="price"
                  checked={priceKind === 'free-until'}
                  onChange={() => setPriceKind('free-until')}
                />
                0800 até um horário, pago depois
              </label>
              {priceKind === 'free-until' && (
                <div className="form-row">
                  <label>
                    0800 até
                    <input value={freeUntil} onChange={(e) => setFreeUntil(e.target.value)} />
                  </label>
                  <label>
                    Depois (R$)
                    <input
                      type="number"
                      min={0}
                      value={afterPrice}
                      onChange={(e) => setAfterPrice(Number(e.target.value))}
                    />
                  </label>
                </div>
              )}
              <label className="radio-row">
                <input
                  type="radio"
                  name="price"
                  checked={priceKind === 'paid'}
                  onChange={() => setPriceKind('paid')}
                />
                Pago
              </label>
              {priceKind === 'paid' && (
                <label>
                  Preço (R$)
                  <input
                    type="number"
                    min={0}
                    value={paidPrice}
                    onChange={(e) => setPaidPrice(Number(e.target.value))}
                  />
                </label>
              )}
            </fieldset>
            <button
              type="submit"
              className="btn btn--primary btn--block"
              disabled={geocoding || submitting}
            >
              {submitting
                ? 'Publicando…'
                : geocoding
                  ? 'Buscando o endereço no mapa…'
                  : me.credits >= FLYER_COST_CREDITS
                    ? `Publicar flyer (−${FLYER_COST_CREDITS} créditos)`
                    : 'Assistir anúncio e publicar'}
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--block"
              disabled={submitting}
              onClick={() => setAdOpen(true)}
            >
              Assistir anúncio (+{CREDITS_PER_AD} créditos)
            </button>
          </form>
        )}

        {createKind === 'coletivo' &&
          (coletivos.some((c) => c.ownerUid === me.uid) ? (
            <p className="muted empty-note">
              Você já tem um coletivo. Cada conta só pode criar um — participar de outros continua
              liberado.
            </p>
          ) : (
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault();
                runPublish(
                  'coletivo',
                  async (progress) => {
                    const photoUrl = coletivoPhoto
                      ? await uploadBg(
                          progress,
                          'Enviando foto',
                          'photos',
                          coletivoPhoto.file,
                          true,
                          0,
                          coletivoBanner ? 50 : 97,
                        )
                      : undefined;
                    const bannerUrl = coletivoBanner
                      ? await uploadBg(
                          progress,
                          'Enviando banner',
                          'photos',
                          coletivoBanner.file,
                          true,
                          coletivoPhoto ? 50 : 0,
                          97,
                        )
                      : undefined;
                    progress('Criando coletivo…', 97);
                    const coletivo = {
                      id: nextId('coletivo'),
                      name: coletivoName.trim(),
                      description: coletivoDesc.trim(),
                      hue: me.bannerHue,
                      ownerUid: me.uid,
                      photoUrl,
                      bannerUrl,
                      memberUids: [me.uid],
                      onlineUids: [me.uid],
                      joinedByMe: true,
                    };
                    addColetivo(coletivo);
                    setTab('coletivos');
                    openColetivo(coletivo.id);
                    return 'Coletivo criado!';
                  },
                  () => {
                    setColetivoName('');
                    setColetivoDesc('');
                    removeLocalFile(setColetivoPhoto)();
                    removeLocalFile(setColetivoBanner)();
                  },
                );
              }}
            >
              <p className="muted empty-note">
                Você só pode criar 1 coletivo, atrelado à sua conta — escolha bem o nome. Participar
                de outros coletivos continua liberado.
              </p>
              <div className="upload-field">
                <span>Foto do coletivo</span>
                <UploadArea
                  accept="image/*"
                  kind="image"
                  hint="Enviar foto do coletivo"
                  file={coletivoPhoto}
                  previewUrl={coletivoPhoto?.url}
                  onRemove={removeLocalFile(setColetivoPhoto)}
                  onFile={pickLocalFile(setColetivoPhoto, (file, url) => ({
                    name: file.name,
                    url,
                    size: file.size,
                    file,
                  }))}
                />
              </div>
              <div className="upload-field banner-upload">
                <span>Banner do coletivo</span>
                <UploadArea
                  accept="image/*"
                  kind="image"
                  hint="Enviar banner do coletivo"
                  file={coletivoBanner}
                  previewUrl={coletivoBanner?.url}
                  onRemove={removeLocalFile(setColetivoBanner)}
                  onFile={pickLocalFile(setColetivoBanner, (file, url) => ({
                    name: file.name,
                    url,
                    size: file.size,
                    file,
                  }))}
                />
              </div>
              <label>
                Nome do coletivo
                <input
                  value={coletivoName}
                  onChange={(e) => setColetivoName(e.target.value)}
                  required
                  placeholder="Ex.: Coletivo Dub ZL"
                />
              </label>
              <label>
                Descrição
                <textarea
                  value={coletivoDesc}
                  onChange={(e) => setColetivoDesc(e.target.value)}
                  rows={3}
                  placeholder="Qual é a missão do coletivo?"
                />
              </label>
              <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
                {submitting ? 'Criando…' : 'Criar coletivo'}
              </button>
            </form>
          ))}
      </Sheet>

      {adOpen && (
        <SimulatedAd
          onClose={() => setAdOpen(false)}
          onReward={() => {
            if (flyerRewardRef.current) return;
            flyerRewardRef.current = true;
            if (pendingFlyer) {
              // +10 do anúncio e −10 do flyer se anulam: saldo fica igual
              // e o flyer entra direto (sem depender do estado atualizado).
              publishFlyer(pendingFlyer, createColetivoId);
              setPendingFlyer(null);
              showToast('Créditos recebidos e flyer publicado!');
              close();
              if (!createColetivoId) setTab('home');
            } else {
              earnCredits(CREDITS_PER_AD);
              showToast(`+${CREDITS_PER_AD} créditos na conta!`);
            }
          }}
        />
      )}
    </>
  );
}
