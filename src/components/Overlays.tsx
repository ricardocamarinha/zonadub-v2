import { useState } from 'react';
import { useApp } from '../app/store';
import { normalizeSearch } from '../lib/format';
import { Avatar, ColetivoAvatar } from './Avatar';
import { Sheet } from './Sheet';
import {
  BellIcon,
  CommentIcon,
  HeartIcon,
  RepostIcon,
  SearchIcon,
  SendIcon,
  TicketIcon,
  UserPlusIcon,
  UsersIcon,
  XIcon,
} from './icons';
import type { NotificationKind } from '../types';


const NOTIFICATION_ICONS: Record<
  NotificationKind,
  { Icon: typeof HeartIcon; className: string; label: string }
> = {
  like: { Icon: HeartIcon, className: 'is-like', label: 'Curtida' },
  comment: { Icon: CommentIcon, className: 'is-comment', label: 'Comentário' },
  repost: { Icon: RepostIcon, className: 'is-repost', label: 'Repost' },
  follow: { Icon: UserPlusIcon, className: 'is-follow', label: 'Novo seguidor' },
  message: { Icon: SendIcon, className: 'is-message', label: 'Mensagem' },
  flyer: { Icon: TicketIcon, className: 'is-flyer', label: 'Flyer' },
  coletivo: { Icon: UsersIcon, className: 'is-coletivo', label: 'Coletivo' },
};

export function NotificationsPanel() {
  const {
    notificationsOpen,
    setNotificationsOpen,
    notifications,
    markNotificationsRead,
    users,
    goToPost,
    goToVenue,
    openProfile,
    openColetivo,
    openConversation,
    setTab,
  } = useApp();
  if (!notificationsOpen) return null;

  const close = () => {
    setNotificationsOpen(false);
    markNotificationsRead();
  };

  const openNotification = (n: (typeof notifications)[number]) => {
    close();
    if (n.postId) goToPost(n.postId);
    else if (n.conversationId) {
      setTab('coletivos');
      openConversation(n.conversationId);
    } else if (n.venueId) goToVenue(n.venueId);
    else if (n.coletivoId) {
      setTab('coletivos');
      openColetivo(n.coletivoId);
    } else if (n.actorUid) openProfile(n.actorUid);
  };

  return (
    <div className="notifications-modal" role="dialog" aria-modal="true" aria-label="Notificações">
      <header className="notifications-head">
        <h2>
          <BellIcon size={20} /> Notificações
        </h2>
        <button type="button" className="icon-btn" onClick={close} aria-label="Fechar notificações">
          <XIcon size={22} />
        </button>
      </header>
      <div className="notifications-list">
        {notifications.map((n) => {
          const { Icon, className, label } = NOTIFICATION_ICONS[n.kind] ?? NOTIFICATION_ICONS.like;
          const actor = n.actorUid ? users[n.actorUid] : undefined;
          return (
            <button
              key={n.id}
              type="button"
              className={`notification-row${n.read ? '' : ' is-unread'}`}
              onClick={() => openNotification(n)}
            >
              <span className="notification-avatar">
                {actor ? (
                  <Avatar
                    name={actor.name}
                    hue={actor.bannerHue}
                    photoUrl={actor.photoUrl}
                    size={46}
                  />
                ) : (
                  <span className="notification-avatar-fallback" aria-hidden="true">
                    <img loading="lazy" decoding="async" src="/assets/logo-zonadub.webp" alt="" />
                  </span>
                )}
                <span className={`notification-icon ${className}`} title={label} aria-label={label}>
                  <Icon size={13} />
                </span>
              </span>
              <span className="notification-main">
                <span>{n.text}</span>
                <small>{n.timeLabel}</small>
              </span>
              {!n.read && <span className="notification-dot" aria-label="Não lida" />}
            </button>
          );
        })}
        {notifications.length === 0 && (
          <p className="muted empty-note">Nenhuma notificação ainda.</p>
        )}
      </div>
    </div>
  );
}

export function SendSheet() {
  const {
    sendTarget,
    setSendTarget,
    users,
    coletivos,
    me,
    sendPostToPerson,
    sendPostToColetivo,
    sendFlyerToPerson,
    sendFlyerToColetivo,
    publishPlaylistToFeed,
    sendPlaylistToPerson,
    sendPlaylistToColetivo,
    setTab,
    openColetivo,
  } = useApp();
  const [query, setQuery] = useState('');
  if (!sendTarget) return null;
  const isFlyer = sendTarget.kind === 'flyer';
  const isPlaylist = sendTarget.kind === 'playlist';
  const q = normalizeSearch(query);
  const people = Object.values(users).filter(
    (u) =>
      u.uid !== me?.uid &&
      u.username &&
      (!q || normalizeSearch(`${u.name} @${u.username}`).includes(q)),
  );
  const groups = coletivos.filter((c) => !q || normalizeSearch(c.name).includes(q));

  const close = () => {
    setSendTarget(null);
    setQuery('');
  };

  // Deslogado: mesmo tratamento para post e flyer — entra primeiro.
  if (!me) {
    return (
      <Sheet title={isPlaylist ? 'Compartilhar playlist' : isFlyer ? 'Compartilhar flyer' : 'Enviar post'} onClose={close}>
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

  return (
    <Sheet
      title={isPlaylist ? 'Compartilhar playlist' : isFlyer ? 'Compartilhar flyer' : 'Enviar post'}
      onClose={close}
    >
      {isPlaylist && (
        <button
          type="button"
          className="btn btn--primary btn--block playlist-publish-btn"
          onClick={() => {
            publishPlaylistToFeed(sendTarget.id);
            close();
            setTab('home');
          }}
        >
          Publicar no feed
        </button>
      )}
      <label className="search-field">
        <SearchIcon size={18} />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar pessoa ou coletivo…"
          aria-label="Buscar destino do envio"
        />
      </label>

      <h3 className="section-label">Pessoas</h3>
      {people.map((u) => (
        <button
          key={u.uid}
          type="button"
          className="list-row"
          onClick={() => {
            if (isPlaylist) sendPlaylistToPerson(sendTarget.id, u.uid);
            else if (isFlyer) sendFlyerToPerson(sendTarget.id, u.uid);
            else sendPostToPerson(sendTarget.id, u.uid);
            close();
            setTab('coletivos');
          }}
        >
          <Avatar name={u.name} hue={u.bannerHue} photoUrl={u.photoUrl} size={40} />
          <span>
            <strong>{u.name}</strong>
            <small>@{u.username}</small>
          </span>
          <SendIcon size={18} />
        </button>
      ))}

      <h3 className="section-label">Coletivos</h3>
      {groups.map((c) => (
        <button
          key={c.id}
          type="button"
          className="list-row"
          onClick={() => {
            if (isPlaylist) sendPlaylistToColetivo(sendTarget.id, c.id);
            else if (isFlyer) sendFlyerToColetivo(sendTarget.id, c.id);
            else sendPostToColetivo(sendTarget.id, c.id);
            close();
            setTab('coletivos');
            openColetivo(c.id);
          }}
        >
          <ColetivoAvatar name={c.name} hue={c.hue} photoUrl={c.photoUrl} size={40} />
          <span>
            <strong>{c.name}</strong>
            <small>{c.memberUids.length} membros</small>
          </span>
          <SendIcon size={18} />
        </button>
      ))}
    </Sheet>
  );
}
