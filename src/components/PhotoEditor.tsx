import { useCallback, useEffect, useRef, useState } from 'react';
import { CameraIcon, ExpandIcon, TrashIcon } from './icons';
import { Sheet } from './Sheet';
import '../styles/area-profile.css';

/**
 * Sistema único de foto (perfil e coletivo, foto e banner):
 * tocar na foto/banner ou no ícone de câmera abre a folha de opções
 * (Trocar foto / Editar foto / Remover foto). Editar — ou trocar por uma
 * nova — abre o editor de recorte: arrastar para posicionar, zoom pelo
 * slider ou pinça, e salvar gera uma imagem nova no canvas que quem chamou
 * sobe pelo upload existente (Cloudinary) e grava onde quiser.
 *
 * Contrato: `onSaveFile` recebe o arquivo já recortado e deve lançar erro
 * se o upload/gravação falhar (a folha mostra a mensagem e continua
 * aberta). Em caso de sucesso a própria folha se fecha via `onClose`.
 * `onRemove` idem.
 */

export interface PhotoEditorSheetProps {
  /** Ex.: "Foto de perfil", "Capa do perfil", "Foto do coletivo". */
  title: string;
  /** URL atual; ausente/vazia = ainda sem foto. */
  currentUrl?: string;
  /** Proporção do recorte: 1 = quadrado (foto), ~3 = retangular (banner). */
  aspect: number;
  /** Mostra o recorte em círculo (foto de perfil/coletivo). */
  round?: boolean;
  onClose: () => void;
  onSaveFile: (file: File) => Promise<void>;
  onRemove?: () => Promise<void>;
}

/** Ícone de câmera no canto da foto/banner (estilo Facebook), só pro dono. */
export function PhotoCameraButton({
  label,
  onClick,
  small = false,
}: {
  label: string;
  onClick: () => void;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      className={`photo-camera-btn${small ? ' photo-camera-btn--small' : ''}`}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <CameraIcon size={small ? 11 : 13} />
    </button>
  );
}

interface Point {
  x: number;
  y: number;
}

const MAX_ZOOM = 3;

export function PhotoEditorSheet({
  title,
  currentUrl,
  aspect,
  round = false,
  onClose,
  onSaveFile,
  onRemove,
}: PhotoEditorSheetProps) {
  const hasPhoto = Boolean(currentUrl);
  const [mode, setMode] = useState<'options' | 'edit'>('options');
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Fonte sendo editada: foto atual (Editar) ou arquivo novo (Trocar).
  const [src, setSrc] = useState<string | null>(null);
  const srcObjectUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [viewSize, setViewSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });

  const pointersRef = useRef(new Map<number, Point>());
  const pinchRef = useRef<{ dist: number; mid: Point } | null>(null);

  useEffect(
    () => () => {
      if (srcObjectUrlRef.current) URL.revokeObjectURL(srcObjectUrlRef.current);
    },
    [],
  );

  const startEdit = useCallback((nextSrc: string) => {
    setSrc(nextSrc);
    setNatural(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setError(null);
    setMode('edit');
  }, []);

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    if (srcObjectUrlRef.current) URL.revokeObjectURL(srcObjectUrlRef.current);
    const url = URL.createObjectURL(file);
    srcObjectUrlRef.current = url;
    startEdit(url);
  };

  // Mede a área de recorte (a altura vem do aspect-ratio no CSS).
  useEffect(() => {
    if (mode !== 'edit') return;
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => setViewSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [mode]);

  const coverScale =
    natural && viewSize ? Math.max(viewSize.w / natural.w, viewSize.h / natural.h) : 0;
  const scale = coverScale * zoom;

  const clampOffset = useCallback(
    (next: Point, zoomValue: number): Point => {
      if (!natural || !viewSize) return next;
      const s = Math.max(viewSize.w / natural.w, viewSize.h / natural.h) * zoomValue;
      const w = natural.w * s;
      const h = natural.h * s;
      return {
        x: Math.min(0, Math.max(viewSize.w - w, next.x)),
        y: Math.min(0, Math.max(viewSize.h - h, next.y)),
      };
    },
    [natural, viewSize],
  );

  // Centraliza quando a imagem carrega e mantém dentro dos limites no resize.
  useEffect(() => {
    if (!natural || !viewSize) return;
    setOffset((prev) => {
      if (prev.x === 0 && prev.y === 0 && zoom === 1) {
        const s = Math.max(viewSize.w / natural.w, viewSize.h / natural.h);
        return {
          x: (viewSize.w - natural.w * s) / 2,
          y: (viewSize.h - natural.h * s) / 2,
        };
      }
      return clampOffset(prev, zoom);
    });
    // Só centraliza/reclampa quando imagem ou tamanho mudam, não a cada arrasto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [natural, viewSize]);

  const applyZoom = useCallback(
    (nextZoomRaw: number, center?: Point) => {
      if (!natural || !viewSize) return;
      const nextZoom = Math.min(MAX_ZOOM, Math.max(1, nextZoomRaw));
      const c = center ?? { x: viewSize.w / 2, y: viewSize.h / 2 };
      setOffset((prev) => {
        const oldScale = Math.max(viewSize.w / natural.w, viewSize.h / natural.h) * zoom;
        const newScale = Math.max(viewSize.w / natural.w, viewSize.h / natural.h) * nextZoom;
        // Mantém o ponto da imagem que estava sob o centro/pinça no mesmo lugar.
        const imgPoint = { x: (c.x - prev.x) / oldScale, y: (c.y - prev.y) / oldScale };
        return clampOffset(
          { x: c.x - imgPoint.x * newScale, y: c.y - imgPoint.y * newScale },
          nextZoom,
        );
      });
      setZoom(nextZoom);
    },
    [natural, viewSize, zoom, clampOffset],
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinchRef.current = null;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pointers = pointersRef.current;
    const previous = pointers.get(e.pointerId);
    if (!previous) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 1) {
      const dx = e.clientX - previous.x;
      const dy = e.clientY - previous.y;
      setOffset((prev) => clampOffset({ x: prev.x + dx, y: prev.y + dy }, zoom));
      return;
    }
    if (pointers.size === 2 && viewportRef.current) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const rect = viewportRef.current.getBoundingClientRect();
      const mid = { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top };
      const last = pinchRef.current;
      if (last && last.dist > 0) {
        setOffset((prev) =>
          clampOffset({ x: prev.x + (mid.x - last.mid.x), y: prev.y + (mid.y - last.mid.y) }, zoom),
        );
        applyZoom(zoom * (dist / last.dist), mid);
      }
      pinchRef.current = { dist, mid };
    }
  };

  const endPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    pinchRef.current = null;
  };

  const save = async () => {
    const img = imgRef.current;
    if (!img || !natural || !viewSize || scale === 0 || busy) return;
    setBusy('save');
    setError(null);
    try {
      const outW = aspect >= 1.5 ? 1200 : 800;
      const outH = Math.round(outW / aspect);
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.drawImage(
        img,
        -offset.x / scale,
        -offset.y / scale,
        viewSize.w / scale,
        viewSize.h / scale,
        0,
        0,
        outW,
        outH,
      );
      const blob = await new Promise<Blob | null>((resolve, reject) => {
        try {
          canvas.toBlob(resolve, 'image/jpeg', 0.9);
        } catch (err) {
          reject(err instanceof Error ? err : new Error('canvas'));
        }
      });
      if (!blob) throw new Error('canvas');
      await onSaveFile(new File([blob], 'foto.jpg', { type: 'image/jpeg' }));
      onClose();
    } catch {
      setError('Não consegui salvar essa foto. Tenta de novo ou troca por outra imagem.');
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!onRemove || busy) return;
    setBusy('remove');
    setError(null);
    try {
      await onRemove();
      onClose();
    } catch {
      setError('Não consegui remover agora. Tenta de novo.');
      setBusy(null);
      setConfirmingRemove(false);
    }
  };

  return (
    <Sheet title={mode === 'edit' ? 'Ajustar foto' : title} onClose={onClose}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        hidden
        aria-label="Escolher imagem"
        onChange={(e) => {
          pickFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {mode === 'options' ? (
        <div className="pe-options">
          {hasPhoto && (
            <div
              className={`pe-current${round ? ' pe-current--round' : ' pe-current--banner'}`}
              style={{ backgroundImage: `url(${currentUrl})` }}
              role="img"
              aria-label={title}
            />
          )}
          {confirmingRemove ? (
            <div className="pe-confirm">
              <strong>Remover esta foto?</strong>
              <div className="pe-confirm-actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => setConfirmingRemove(false)}
                  disabled={busy !== null}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn btn--danger"
                  onClick={() => void remove()}
                  disabled={busy !== null}
                >
                  {busy === 'remove' ? 'Removendo…' : 'Remover'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="pe-option"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy !== null}
              >
                <CameraIcon size={20} />
                <span>{hasPhoto ? 'Trocar foto' : 'Adicionar foto'}</span>
              </button>
              {hasPhoto && (
                <button
                  type="button"
                  className="pe-option"
                  onClick={() => currentUrl && startEdit(currentUrl)}
                  disabled={busy !== null}
                >
                  <ExpandIcon size={20} />
                  <span>Editar foto</span>
                </button>
              )}
              {hasPhoto && onRemove && (
                <button
                  type="button"
                  className="pe-option pe-option--danger"
                  onClick={() => setConfirmingRemove(true)}
                  disabled={busy !== null}
                >
                  <TrashIcon size={20} />
                  <span>Remover foto</span>
                </button>
              )}
            </>
          )}
          {error && (
            <p className="pe-error" role="alert">
              {error}
            </p>
          )}
        </div>
      ) : (
        <div className="pe-editor">
          <div
            ref={viewportRef}
            className={`pe-viewport${round ? ' pe-viewport--round' : ''}${aspect >= 1.5 ? ' pe-viewport--wide' : ''}`}
            style={{ aspectRatio: String(aspect) }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endPointer}
            onPointerCancel={endPointer}
            role="img"
            aria-label="Área de recorte da foto. Arraste para posicionar."
          >
            {src && (
              <img
                ref={imgRef}
                src={src}
                alt=""
                crossOrigin="anonymous"
                draggable={false}
                className="pe-img"
                style={
                  natural && viewSize
                    ? {
                        width: natural.w * scale,
                        height: natural.h * scale,
                        transform: `translate(${offset.x}px, ${offset.y}px)`,
                      }
                    : { opacity: 0 }
                }
                onLoad={(e) =>
                  setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
                }
                onError={() => setError('Não consegui abrir essa imagem. Troca por outra foto.')}
              />
            )}
          </div>
          <p className="muted pe-hint">Arraste para posicionar</p>
          <label className="pe-zoom">
            <span>Zoom</span>
            <input
              type="range"
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={zoom}
              aria-label="Zoom da foto"
              onChange={(e) => applyZoom(Number(e.target.value))}
            />
          </label>
          {error && (
            <p className="pe-error" role="alert">
              {error}
            </p>
          )}
          <div className="pe-actions">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                setError(null);
                setMode('options');
              }}
              disabled={busy !== null}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => void save()}
              disabled={busy !== null || !natural}
            >
              {busy === 'save' ? 'Salvando…' : 'Salvar foto'}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
