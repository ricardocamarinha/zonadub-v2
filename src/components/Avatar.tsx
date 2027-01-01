import { initials } from '../lib/format';
import { lightImageUrl } from '../lib/media';

interface AvatarProps {
  name: string;
  hue: number;
  photoUrl?: string;
  size?: number;
  online?: boolean;
  onClick?: () => void;
  label?: string;
}

export function Avatar({ name, hue, photoUrl, size = 40, online, onClick, label }: AvatarProps) {
  const content = photoUrl ? (
    <img loading="lazy" decoding="async" src={lightImageUrl(photoUrl, Math.max(96, size * 2))} alt={name} className="avatar-img" />
  ) : (
    <span className="avatar-initials" style={{ fontSize: size * 0.38 }}>
      {initials(name)}
    </span>
  );
  const style = {
    width: size,
    height: size,
    background: `linear-gradient(135deg, hsl(${hue} 65% 42%), hsl(${(hue + 60) % 360} 70% 30%))`,
  };
  const inner = (
    <>
      {content}
      {online && <span className="online-dot" aria-label="online agora" />}
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        className="avatar"
        style={style}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        aria-label={label ?? name}
      >
        {inner}
      </button>
    );
  }
  return (
    <span className="avatar" style={style} role="img" aria-label={label ?? name}>
      {inner}
    </span>
  );
}

export function ColetivoAvatar({
  name,
  hue,
  photoUrl,
  size = 40,
  onClick,
}: {
  name: string;
  hue: number;
  photoUrl?: string;
  size?: number;
  onClick?: () => void;
}) {
  return (
    <Avatar name={name} hue={hue} photoUrl={photoUrl} size={size} onClick={onClick} label={`Abrir ${name}`} />
  );
}
