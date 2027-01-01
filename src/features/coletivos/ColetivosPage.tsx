import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../app/store';
import { Avatar, ColetivoAvatar } from '../../components/Avatar';
import { ChevronLeftIcon, SendIcon } from '../../components/icons';
import { SharedFlyerCard } from '../../components/FlyerCard';
import { PostCard } from '../../components/PostCard';
import { PlaylistCard } from '../../components/PlaylistUI';
import { sortConversationsByLastActivity } from '../../lib/conversations';
import { PhotoCameraButton, PhotoEditorSheet } from '../../components/PhotoEditor';
import { uploadOrDataUrl } from '../../lib/upload';
import { isFirebaseConfigured } from '../../services/firebase/env';
import type { Coletivo, Conversation } from '../../types';
import '../../styles/area-profile.css';

function lastMessageLabel(conv: Conversation, meUid?: string): string {
  const last = conv.messages[conv.messages.length - 1];
  if (!last) return '';
  if (last.playlist)
    return last.senderUid === meUid ? 'Você enviou uma playlist' : 'Enviou uma playlist pra você';
  if (last.flyer)
    return last.senderUid === meUid ? 'Você enviou um flyer' : 'Enviou um flyer pra você';
  if (last.postId)
    return last.senderUid === meUid ? 'Você enviou um post' : 'Enviou um post pra você';
  return last.text ?? '';
}

function ConversationRow({ conv }: { conv: Conversation }) {
  const { users, openConversation, me } = useApp();
  const other = users[conv.otherUid];
  if (!other) return null;
  return (
    <button type="button" className="list-row" onClick={() => openConversation(conv.id)}>
      <Avatar name={other.name} hue={other.bannerHue} photoUrl={other.photoUrl} size={46} />
      <span className="list-row-main">
        <strong>{other.name}</strong>
        <small className={conv.unread ? 'is-unread-text' : ''}>
          {lastMessageLabel(conv, me?.uid)}
        </small>
      </span>
      <span className="list-row-side">
        <small>{conv.updatedLabel}</small>
        {conv.unread > 0 && <span className="badge">{conv.unread}</span>}
      </span>
    </button>
  );
}

function MessagesArea({
  conversations,
  onShowAll,
}: {
  conversations: Conversation[];
  onShowAll: () => void;
}) {
  const orderedConversations = sortConversationsByLastActivity(conversations);
  const hasUnread = conversations.some((c) => c.unread > 0);
  return (
    <section aria-label="Mensagens">
      <div className="section-head">
        <h1 className="page-title">Mensagens</h1>
        <button
          type="button"
          className="btn btn--ghost btn--small section-head-btn"
          onClick={onShowAll}
          aria-label={
            hasUnread ? 'Ver mais mensagens, há mensagens não lidas' : 'Ver mais mensagens'
          }
        >
          Ver mais
          {hasUnread && <span className="unread-dot" aria-hidden="true" />}
        </button>
      </div>
      {orderedConversations.slice(0, 3).map((conv) => (
        <ConversationRow key={conv.id} conv={conv} />
      ))}
      {conversations.length === 0 && <p className="muted empty-note">Nenhuma conversa ainda.</p>}
    </section>
  );
}

/** Tela de mensagens: todas as conversas, com voltar. */
function AllMessages({
  conversations,
  onBack,
}: {
  conversations: Conversation[];
  onBack: () => void;
}) {
  const orderedConversations = sortConversationsByLastActivity(conversations);
  return (
    <div className="page">
      <button type="button" className="back-btn" onClick={onBack}>
        <ChevronLeftIcon size={20} /> Coletivos
      </button>
      <h1 className="page-title">Mensagens</h1>
      {orderedConversations.map((conv) => (
        <ConversationRow key={conv.id} conv={conv} />
      ))}
      {conversations.length === 0 && <p className="muted empty-note">Nenhuma conversa ainda.</p>}
    </div>
  );
}

function ColetivoDetail({ coletivo }: { coletivo: Coletivo }) {
  const {
    users,
    posts,
    openColetivo,
    toggleJoinColetivo,
    setCreateKind,
    openProfile,
    me,
    showToast,
  } = useApp();
  const [onlineExpanded, setOnlineExpanded] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  // Foto/banner do dono: mesma folha de opções do perfil. O store não tem
  // ação de atualizar coletivo, então grava direto no Firestore (as regras
  // permitem o dono editar) com prévia local até o snapshot confirmar.
  const isOwner = Boolean(me && coletivo.ownerUid === me.uid);
  const [photoSheet, setPhotoSheet] = useState<'photoUrl' | 'bannerUrl' | null>(null);
  const [mediaOverride, setMediaOverride] = useState<{ photoUrl?: string; bannerUrl?: string }>({});
  const photoUrl = mediaOverride.photoUrl ?? coletivo.photoUrl;
  const bannerUrl = mediaOverride.bannerUrl ?? coletivo.bannerUrl;

  const saveColetivoImage = async (field: 'photoUrl' | 'bannerUrl', url: string) => {
    const previous = mediaOverride[field];
    setMediaOverride((prev) => ({ ...prev, [field]: url }));
    try {
      if (!isFirebaseConfigured) throw new Error('Firebase não configurado.');
      const [{ db }, { doc, updateDoc }] = await Promise.all([
        import('../../services/firebase/config'),
        import('firebase/firestore'),
      ]);
      if (!db) throw new Error('Firebase não configurado.');
      await updateDoc(doc(db, 'coletivos', coletivo.id), { [field]: url });
    } catch (err) {
      setMediaOverride((prev) => ({ ...prev, [field]: previous }));
      throw err;
    }
  };
  const online = coletivo.onlineUids.map((uid) => users[uid]).filter(Boolean);
  const members = coletivo.memberUids.map((uid) => users[uid]).filter(Boolean);
  const visibleOnline = onlineExpanded ? online : online.slice(0, 3);
  const coletivoPosts = posts.filter((p) => p.coletivoId === coletivo.id);

  if (showMembers) {
    return (
      <div className="page">
        <button type="button" className="back-btn" onClick={() => setShowMembers(false)}>
          <ChevronLeftIcon size={20} /> {coletivo.name}
        </button>
        <h1 className="page-title">Membros</h1>
        {members.map((user) => (
          <button
            key={user.uid}
            type="button"
            className="list-row"
            onClick={() => openProfile(user.uid)}
          >
            <Avatar
              name={user.name}
              hue={user.bannerHue}
              photoUrl={user.photoUrl}
              size={46}
              online={coletivo.onlineUids.includes(user.uid)}
            />
            <span className="list-row-main">
              <strong>{user.name}</strong>
              <small>
                @{user.username}
                {coletivo.ownerUid === user.uid ? ' • criador' : ''}
              </small>
            </span>
          </button>
        ))}
        {members.length === 0 && <p className="muted empty-note">Nenhum membro ainda.</p>}
      </div>
    );
  }

  return (
    <div className="page">
      <button type="button" className="back-btn" onClick={() => openColetivo(null)}>
        <ChevronLeftIcon size={20} /> Coletivos
      </button>
      <div
        className={`coletivo-banner${isOwner ? ' is-editable' : ''}`}
        role={isOwner ? 'button' : 'img'}
        tabIndex={isOwner ? 0 : undefined}
        aria-label={isOwner ? 'Alterar banner do coletivo' : `Banner do ${coletivo.name}`}
        onClick={isOwner ? () => setPhotoSheet('bannerUrl') : undefined}
        onKeyDown={
          isOwner
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setPhotoSheet('bannerUrl');
                }
              }
            : undefined
        }
        style={{
          backgroundImage: bannerUrl
            ? `url(${bannerUrl})`
            : `linear-gradient(140deg, hsl(${coletivo.hue} 60% 34%), hsl(${(coletivo.hue + 80) % 360} 65% 18%))`,
        }}
      >
        {isOwner && (
          <PhotoCameraButton
            label="Alterar banner do coletivo"
            onClick={() => setPhotoSheet('bannerUrl')}
          />
        )}
      </div>
      <header className="coletivo-head">
        <span className="coletivo-head-avatar photo-edit-wrap">
          <Avatar
            name={coletivo.name}
            hue={coletivo.hue}
            photoUrl={photoUrl || undefined}
            size={64}
            onClick={isOwner ? () => setPhotoSheet('photoUrl') : undefined}
            label={isOwner ? 'Alterar foto do coletivo' : coletivo.name}
          />
          {isOwner && (
            <PhotoCameraButton
              small
              label="Alterar foto do coletivo"
              onClick={() => setPhotoSheet('photoUrl')}
            />
          )}
        </span>
        <div>
          <h1>{coletivo.name}</h1>
          <p className="muted">{coletivo.description}</p>
          <button
            type="button"
            className="members-link"
            onClick={() => setShowMembers(true)}
            aria-label={`Ver os ${coletivo.memberUids.length} membros`}
          >
            {coletivo.memberUids.length} membros
          </button>
        </div>
        <button
          type="button"
          className={`btn ${coletivo.joinedByMe ? 'btn--ghost' : 'btn--primary'}`}
          onClick={() => toggleJoinColetivo(coletivo.id)}
        >
          {coletivo.joinedByMe ? 'Participando' : 'Entrar'}
        </button>
      </header>

      <section aria-label="Quem está online" className="online-box">
        <h2>
          Online agora <span className="online-count">{online.length}</span>
        </h2>
        <div className="online-row">
          {visibleOnline.map((user) => (
            <span key={user.uid} className="online-person">
              <Avatar
                name={user.name}
                hue={user.bannerHue}
                photoUrl={user.photoUrl}
                size={32}
                online
                onClick={() => openProfile(user.uid)}
                label={`Abrir perfil de ${user.name} (online)`}
              />
              {onlineExpanded && <small>@{user.username}</small>}
            </span>
          ))}
          {!onlineExpanded && online.length > 3 && (
            <button
              type="button"
              className="online-more"
              onClick={() => setOnlineExpanded(true)}
              aria-label={`Ver todos os ${online.length} online`}
            >
              +{online.length - 3}
            </button>
          )}
          {online.length === 0 && <p className="muted">Ninguém online agora.</p>}
        </div>
        {onlineExpanded && online.length > 3 && (
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={() => setOnlineExpanded(false)}
          >
            Mostrar menos
          </button>
        )}
      </section>

      <button type="button" className="composer" onClick={() => setCreateKind('post')}>
        <span>Postar no {coletivo.name}…</span>
      </button>

      {coletivoPosts.length === 0 && <p className="muted empty-note">Nenhum post ainda.</p>}
      {coletivoPosts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}

      {isOwner && photoSheet && (
        <PhotoEditorSheet
          title={photoSheet === 'photoUrl' ? 'Foto do coletivo' : 'Banner do coletivo'}
          currentUrl={(photoSheet === 'photoUrl' ? photoUrl : bannerUrl) || undefined}
          aspect={photoSheet === 'photoUrl' ? 1 : 3}
          round={photoSheet === 'photoUrl'}
          onClose={() => setPhotoSheet(null)}
          onSaveFile={async (file) => {
            const url = await uploadOrDataUrl(me?.uid, 'profile', file, true);
            await saveColetivoImage(photoSheet, url);
            showToast(photoSheet === 'photoUrl' ? 'Foto atualizada!' : 'Banner atualizado!');
          }}
          onRemove={async () => {
            // '' (não undefined): o sanitize do backend apaga undefined e a
            // remoção não persistiria; vazio é falsy em toda exibição.
            await saveColetivoImage(photoSheet, '');
            showToast(photoSheet === 'photoUrl' ? 'Foto removida' : 'Banner removido');
          }}
        />
      )}
    </div>
  );
}

function ChatView({ conversationId }: { conversationId: string }) {
  const { conversations, users, me, posts, openConversation, sendChatMessage, openProfile } =
    useApp();
  const [text, setText] = useState('');
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);
  const conv = conversations.find((c) => c.id === conversationId);
  const messageCount = conv?.messages.length ?? 0;

  // Altura visível real (teclado aberto encolhe o visual viewport no celular):
  // a conversa usa essa altura para a caixa de mensagem nunca sumir atrás do teclado.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      document.documentElement.style.setProperty('--chat-vh', `${vv.height}px`);
      setKeyboardOpen(window.innerHeight - vv.height > 120);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      document.documentElement.style.removeProperty('--chat-vh');
    };
  }, []);

  // Ao abrir a conversa e ao enviar/receber, rola para a última mensagem.
  useEffect(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [conversationId, messageCount, keyboardOpen]);

  if (!conv) return null;
  const other = users[conv.otherUid];

  return (
    <div className={`page page--chat${keyboardOpen ? ' is-keyboard-open' : ''}`}>
      <header className="chat-head">
        <button
          type="button"
          className="icon-btn"
          onClick={() => openConversation(null)}
          aria-label="Voltar"
        >
          <ChevronLeftIcon size={22} />
        </button>
        <Avatar
          name={other.name}
          hue={other.bannerHue}
          photoUrl={other.photoUrl}
          size={40}
          onClick={() => openProfile(other.uid)}
        />
        <div>
          <strong>{other.name}</strong>
          <small className="muted">@{other.username}</small>
        </div>
      </header>

      <div className="chat-messages" ref={messagesRef}>
        {conv.messages.map((message) => {
          const mine = message.senderUid === me?.uid;
          const sharedPost = message.postId
            ? posts.find((p) => p.id === message.postId)
            : undefined;
          return (
            <div key={message.id} className={`chat-bubble${mine ? ' is-mine' : ''}`}>
              {message.playlist ? (
                <PlaylistCard playlist={message.playlist} compact />
              ) : message.flyer ? (
                <SharedFlyerCard flyer={message.flyer} />
              ) : sharedPost ? (
                <div className="shared-post">
                  <strong>
                    {sharedPost.playlist
                      ? `🎧 Playlist: ${sharedPost.playlist.name}`
                      : sharedPost.tune
                        ? `🎵 ${sharedPost.tune.title} — ${sharedPost.tune.artist}`
                        : (sharedPost.mediaLabel ?? 'Post compartilhado')}
                  </strong>
                  <p>{sharedPost.text}</p>
                  <small>Post de @{users[sharedPost.authorUid]?.username}</small>
                </div>
              ) : (
                <p>{message.text}</p>
              )}
              <small>{message.timeLabel}</small>
            </div>
          );
        })}
      </div>

      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          sendChatMessage(conv.id, text);
          setText('');
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Mensagem para ${other.name.split(' ')[0]}…`}
          aria-label="Escrever mensagem"
        />
        <button type="submit" className="round-btn round-btn--accent" aria-label="Enviar mensagem">
          <SendIcon size={19} />
        </button>
      </form>
    </div>
  );
}

/** Carrossel de coletivos sugeridos: os que a pessoa ainda não participa nem criou. */
function SuggestedColetivos() {
  const { coletivos, me, openColetivo, toggleJoinColetivo } = useApp();
  const suggested = coletivos
    .filter(
      (c) => !c.joinedByMe && c.ownerUid !== me?.uid && !(me && c.memberUids.includes(me.uid)),
    )
    .sort((a, b) => b.memberUids.length - a.memberUids.length)
    .slice(0, 10);
  if (suggested.length === 0) return null;
  return (
    <section aria-label="Coletivos sugeridos" className="suggest-section suggest-section--in-page">
      <h3 className="suggest-title">Coletivos sugeridos</h3>
      <div className="suggest-carousel">
        {suggested.map((coletivo) => (
          <div key={coletivo.id} className="suggest-card">
            <button
              type="button"
              className="suggest-card-main"
              onClick={() => openColetivo(coletivo.id)}
              aria-label={`Ver ${coletivo.name}`}
            >
              <ColetivoAvatar
                name={coletivo.name}
                hue={coletivo.hue}
                photoUrl={coletivo.photoUrl || undefined}
                size={56}
              />
              <span className="suggest-card-name">{coletivo.name}</span>
              <span className="suggest-card-sub">
                {coletivo.memberUids.length}{' '}
                {coletivo.memberUids.length === 1 ? 'membro' : 'membros'}
              </span>
            </button>
            <div className="suggest-card-actions">
              {me && (
                <button
                  type="button"
                  className="btn btn--primary btn--small"
                  onClick={() => toggleJoinColetivo(coletivo.id)}
                >
                  Entrar
                </button>
              )}
              <button
                type="button"
                className="btn btn--ghost btn--small"
                onClick={() => openColetivo(coletivo.id)}
              >
                Ver
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ColetivosPage() {
  const { coletivos, conversations, coletivoId, conversationId, openColetivo, setCreateKind, me } =
    useApp();
  const alreadyHasColetivo = Boolean(me && coletivos.some((c) => c.ownerUid === me.uid));
  const [showAllMessages, setShowAllMessages] = useState(false);

  if (conversationId) return <ChatView conversationId={conversationId} />;
  const open = coletivos.find((c) => c.id === coletivoId);
  if (open) return <ColetivoDetail key={open.id} coletivo={open} />;
  if (showAllMessages) {
    return <AllMessages conversations={conversations} onBack={() => setShowAllMessages(false)} />;
  }

  return (
    <div className="page">
      <MessagesArea conversations={conversations} onShowAll={() => setShowAllMessages(true)} />

      <section aria-label="Coletivos" className="coletivos-section">
        <div className="section-head">
          <h2 className="page-title">Coletivos</h2>
          {/* Já criou o seu (1 por conta): nenhum botão — some de vez. */}
          {!alreadyHasColetivo && (
            <button
              type="button"
              className="btn btn--primary btn--small section-head-btn"
              onClick={() => setCreateKind('coletivo')}
            >
              + Criar coletivo
            </button>
          )}
        </div>

        <SuggestedColetivos />

        {coletivos.map((coletivo) => (
          <button
            key={coletivo.id}
            type="button"
            className="list-row"
            onClick={() => openColetivo(coletivo.id)}
          >
            <ColetivoAvatar
              name={coletivo.name}
              hue={coletivo.hue}
              photoUrl={coletivo.photoUrl}
              size={50}
            />
            <span className="list-row-main">
              <strong>{coletivo.name}</strong>
              <small>{coletivo.description}</small>
              <small>
                {coletivo.memberUids.length} membros • {coletivo.onlineUids.length} online
              </small>
            </span>
          </button>
        ))}
        {coletivos.length === 0 && <p className="muted empty-note">Nenhum coletivo ainda.</p>}
      </section>
    </div>
  );
}
