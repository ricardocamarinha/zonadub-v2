import { useRef, useState } from 'react';
import { ImageIcon, MusicIcon, VideoIcon, XIcon } from './icons';

export type UploadKind = 'image' | 'video' | 'audio' | 'media';

export interface UploadedFileInfo {
  name: string;
  size?: number;
  type?: string;
}

function formatSize(bytes?: number): string | null {
  if (bytes === undefined || !Number.isFinite(bytes)) return null;
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = units[0];
  for (let i = 1; i < units.length && value >= 1024; i += 1) {
    value /= 1024;
    unit = units[i];
  }
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${unit}`;
}

function matchesAccept(file: File, accept: string): boolean {
  return accept.split(',').some((raw) => {
    const rule = raw.trim().toLowerCase();
    if (!rule) return false;
    if (rule.startsWith('.')) return file.name.toLowerCase().endsWith(rule);
    if (rule.endsWith('/*')) return file.type.startsWith(rule.slice(0, -1));
    return file.type === rule;
  });
}

interface UploadAreaProps {
  accept: string;
  kind: UploadKind;
  /** Rótulo curto do que enviar, ex.: "Foto do celular". */
  hint: string;
  file: UploadedFileInfo | null;
  /** Prévia já resolvida (data URL/Storage) para foto ou vídeo. */
  previewUrl?: string;
  onFile: (file: File) => void;
  onRemove?: () => void;
}

/**
 * Área de upload personalizada: caixa tracejada que abre o seletor ao tocar
 * e aceita arrastar e soltar no desktop. Com arquivo, mostra prévia, nome
 * e tamanho, e vira "trocar o arquivo".
 */
export function UploadArea({
  accept,
  kind,
  hint,
  file,
  previewUrl,
  onFile,
  onRemove,
}: UploadAreaProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const dragCount = useRef(0);

  const pick = (picked: File | undefined) => {
    if (picked && matchesAccept(picked, accept)) onFile(picked);
  };

  const isVideo = kind === 'video' || (file?.type?.startsWith('video/') ?? false);
  const Icon = kind === 'audio' ? MusicIcon : isVideo ? VideoIcon : ImageIcon;
  const size = formatSize(file?.size);

  return (
    <div
      className={`upload-area${dragging ? ' is-dragging' : ''}${file ? ' has-file' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={file ? `Trocar arquivo: ${file.name}` : `Enviar arquivo: ${hint}`}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        dragCount.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        dragCount.current -= 1;
        if (dragCount.current <= 0) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragCount.current = 0;
        setDragging(false);
        pick(e.dataTransfer.files?.[0]);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {file && onRemove && (
        <button
          type="button"
          className="upload-area-remove"
          aria-label={`Remover ${file.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          <XIcon size={16} />
        </button>
      )}
      {file && previewUrl && !isVideo && kind !== 'audio' ? (
        <img loading="lazy" decoding="async" className="upload-area-preview" src={previewUrl} alt="" />
      ) : file && previewUrl && isVideo ? (
        <video
          className="upload-area-preview"
          src={previewUrl}
          muted
          playsInline
          preload="metadata"
        />
      ) : (
        <span className="upload-area-icon" aria-hidden="true">
          <Icon size={42} />
        </span>
      )}
      {file ? (
        <>
          <span className="upload-area-name">{file.name}</span>
          {size && <span className="upload-area-size">{size}</span>}
          <span className="upload-area-hint">Clique ou arraste para trocar o arquivo</span>
        </>
      ) : (
        <>
          <span className="upload-area-title">{hint}</span>
          <span className="upload-area-hint">Clique ou arraste para enviar</span>
        </>
      )}
    </div>
  );
}
