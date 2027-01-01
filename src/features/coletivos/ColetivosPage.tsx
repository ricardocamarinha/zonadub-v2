import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../app/store';
import { Avatar, ColetivoAvatar } from '../../components/Avatar';
import {
  ChevronLeftIcon,
  DotsIcon,
  GearIcon,
  LockIcon,
  SearchIcon,
  SendIcon,
  XIcon,
} from '../../components/icons';
import { SharedFlyerCard } from '../../components/FlyerCard';
import { PostCard } from '../../components/PostCard';
import { CreateBar } from '../../components/CreateBar';
import { PlaylistCard } from '../../components/PlaylistUI';
import { sortConversationsByLastActivity } from '../../lib/conversations';
import { normalizeSearch } from '../../lib/format';
import { PhotoCameraButton, PhotoEditorSheet } from '../../components/PhotoEditor';
import { uploadOrDataUrl } from '../../lib/upload';
import { lightImageUrl } from '../../lib/media';
import { isFirebaseConfigured } from '../../services/firebase/env';
import {
  canExpelMember,
  canModerateColetivo,
  canSeeColetivoContent,
  coletivoRoleLabel,
  isColetivoAdmin,
} from '../../lib/coletivoRoles';
import type { Coletivo, Conversation, UserProfile } from '../../types';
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
  const { users, openConversation, me, onlineUids, coletivos, openColetivo } = useApp();
  const other = users[conv.otherUid];
  if (!other) return null;
  const pinnedColetivo = other.pinnedColetivoId
    ? coletivos.find((c) => c.id === other.pinnedColetivoId)
    : undefined;
  return (
    <div
      className="list-row conversation-row"
      role="button"
      tabIndex={0}
      onClick={() => openConversation(conv.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openConversation(conv.id);
        }
      }}
    >
      <Avatar
        name={other.name}
        hue={other.bannerHue}
        photoUrl={other.photoUrl}
        size={46}
        online={onlineUids.has(other.uid)}
      />
      <span className="list-row-main">
        <span className="name-with-pinned">
          <strong>{other.name}</strong>
          {pinnedColetivo && (
            <ColetivoAvatar
              name={pinnedColetivo.name}
              hue={pinnedColetivo.hue}
              photoUrl={pinnedColetivo.photoUrl || undefined}
              size={24}
              onClick={() => openColetivo(pinnedColetivo.id)}
            />
          )}
        </span>
        <small className={conv.unread ? 'is-unread-text' : ''}>
          {lastMessageLabel(conv, me?.uid)}
        </small>
      </span>
      <span className="list-row-side">
        <small>{conv.updatedLabel}</small>
        {conv.unread > 0 && <span className="badge">{conv.unread}</span>}
      </span>
    </div>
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
  const { users } = useApp();
  const [query, setQuery] = useState('');
  const q = normalizeSearch(query);
  // Busca de mensagens mora aqui (não na busca geral): filtra por pessoa
  // (@/nome) e pelo conteúdo das mensagens da conversa.
  const filtered = sortConversationsByLastActivity(conversations).filter((conv) => {
    if (!q) return true;
    const other = users[conv.otherUid];
    const haystack = [
      other ? `${other.name} @${other.username}` : '',
      ...conv.messages.map((m) =>
        [
          m.text ?? '',
          m.flyer ? `${m.flyer.title} ${m.flyer.venueName}` : '',
          m.playlist?.name ?? '',
        ].join(' '),
      ),
    ].join(' ');
    return normalizeSearch(haystack).includes(q);
  });
  return (
    <div className="page">
      <button type="button" className="back-btn" onClick={onBack}>
        <ChevronLeftIcon size={20} /> Coletivos
      </button>
      <h1 className="page-title">Mensagens</h1>
      <form
        className="search-field messages-search"
        onSubmit={(e) => e.preventDefault()}
        role="search"
      >
        <SearchIcon size={18} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar conversa ou mensagem…"
          aria-label="Buscar conversa ou mensagem"
          autoComplete="off"
          enterKeyHint="search"
        />
        {query && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => setQuery('')}
            aria-label="Limpar busca de mensagens"
          >
            <XIcon size={16} />
          </button>
        )}
      </form>
      {filtered.map((conv) => (
        <ConversationRow key={conv.id} conv={conv} />
      ))}
      {conversations.length === 0 && <p className="muted empty-note">Nenhuma conversa ainda.</p>}
      {conversations.length > 0 && filtered.length === 0 && (
        <p className="muted empty-note">Nada encontrado para “{query.trim()}”.</p>
      )}
    </div>
  );
}

function ColetivoDetail({ coletivo }: { coletivo: Coletivo }) {
  const {
    users,
    posts,
    openColetivo,
    toggleJoinColetivo,
    updateColetivo,
    decideJoinRequest,
    expelColetivoMember,
    setColetivoAdmin,
    setColetivoCustomRole,
    leaveColetivo,
    openProfile,
    me,
    showToast,
    setPublishing,
  } = useApp();
  const [showMembers, setShowMembers] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [memberMenu, setMemberMenu] = useState<UserProfile | null>(null);
  const [confirmAction, setConfirmAction] = useState<'leave' | 'expel' | null>(null);
  const [editName, setEditName] = useState(coletivo.name);
  const [editDescription, setEditDescription] = useState(coletivo.description);
  const [roleDraft, setRoleDraft] = useState('');
  // Foto/banner do dono: mesma folha de opções do perfil, gravando direto no
  // Firestore (regras permitem o dono) com prévia local até o snapshot confirmar.
  const isOwner = Boolean(me && coletivo.ownerUid === me.uid);
  const isMember = coletivo.joinedByMe;
  const canModerate = canModerateColetivo(coletivo, me?.uid);
  const canSeeContent = canSeeColetivoContent(coletivo, me?.uid);
  const [photoSheet, setPhotoSheet] = useState<'photoUrl' | 'bannerUrl' | null>(null);
  const [mediaOverride, setMediaOverride] = useState<{ photoUrl?: string; bannerUrl?: string }>({});
  const photoUrl = mediaOverride.photoUrl ?? coletivo.photoUrl;
  const bannerUrl = mediaOverride.bannerUrl ?? coletivo.bannerUrl;
  const pendingRequests = (coletivo.joinRequestUids ?? []).map((uid) => users[uid]).filter(Boolean);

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
  const members = coletivo.memberUids.map((uid) => users[uid]).filter(Boolean);
  const coletivoPosts = posts.filter((p) => p.coletivoId === coletivo.id);

  const openSettings = () => {
    setEditName(coletivo.name);
    setEditDescription(coletivo.description);
    setSettingsOpen(true);
  };

  if (showMembers && canSeeContent) {
    return (
      <div className="page">
        <button type="button" className="back-btn" onClick={() => setShowMembers(false)}>
          <ChevronLeftIcon size={20} /> {coletivo.name}
        </button>
        <h1 className="page-title">Membros</h1>
        {members.map((user) => {
          const role = coletivoRoleLabel(coletivo, user.uid);
          const showMenu =
            canModerate &&
            user.uid !== me?.uid &&
            user.uid !== coletivo.ownerUid &&
            (isOwner || canExpelMember(coletivo, me?.uid ?? null, user.uid));
          return (
            <div key={user.uid} className="list-row coletivo-member-row">
              <button
                type="button"
                className="coletivo-member-main"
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
                  <small className="coletivo-member-role">
                    {role} • @{user.username}
                  </small>
                </span>
              </button>
              {showMenu && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Opções de ${user.name}`}
                  onClick={() => {
                    setRoleDraft(coletivo.customRoles?.[user.uid] ?? '');
                    setMemberMenu(user);
                  }}
                >
                  <DotsIcon size={20} />
                </button>
              )}
            </div>
          );
        })}
        {members.length === 0 && <p className="muted empty-note">Nenhum membro ainda.</p>}

        {memberMenu && (
          <div
            className="overlay"
            role="dialog"
            aria-modal="true"
            aria-label={`Opções de ${memberMenu.name}`}
          >
            <button
              type="button"
              className="overlay-backdrop"
              onClick={() => setMemberMenu(null)}
              aria-label="Fechar"
            />
            <div className="sheet">
              <span className="sheet-handle" aria-hidden="true" />
              <header className="sheet-header">
                <h2>{memberMenu.name}</h2>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setMemberMenu(null)}
                  aria-label="Fechar"
                >
                  <XIcon size={20} />
                </button>
              </header>
              {isOwner && (
                <>
                  <div className="coletivo-admin-row">
                    <span>
                      <strong>Administrador</strong>
                      <small>
                        {isColetivoAdmin(coletivo, memberMenu.uid) ? 'Ativado' : 'Desativado'}
                      </small>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isColetivoAdmin(coletivo, memberMenu.uid)}
                      aria-label={`Administrador: ${memberMenu.name}`}
                      className={`switch${isColetivoAdmin(coletivo, memberMenu.uid) ? ' is-on' : ''}`}
                      onClick={() =>
                        setColetivoAdmin(
                          coletivo.id,
                          memberMenu.uid,
                          !isColetivoAdmin(coletivo, memberMenu.uid),
                        )
                      }
                    >
                      <span />
                    </button>
                  </div>
                  <form
                    className="coletivo-role-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      setColetivoCustomRole(coletivo.id, memberMenu.uid, roleDraft || null);
                      setMemberMenu(null);
                    }}
                  >
                    <label className="coletivo-role-label">
                      Cargo personalizado
                      <input
                        className="coletivo-role-input"
                        value={roleDraft}
                        onChange={(e) => setRoleDraft(e.target.value)}
                        placeholder="Ex.: Selector"
                        maxLength={30}
                      />
                    </label>
                    <button type="submit" className="btn btn--primary btn--small">
                      Salvar cargo
                    </button>
                    {coletivo.customRoles?.[memberMenu.uid] && (
                      <button
                        type="button"
                        className="btn btn--ghost btn--small"
                        onClick={() => {
                          setColetivoCustomRole(coletivo.id, memberMenu.uid, null);
                          setMemberMenu(null);
                        }}
                      >
                        Remover cargo
                      </button>
                    )}
                  </form>
                </>
              )}
              {canExpelMember(coletivo, me?.uid ?? null, memberMenu.uid) && (
                <button
                  type="button"
                  className="coletivo-menu-item coletivo-menu-item--danger"
                  onClick={() => setConfirmAction('expel')}
                >
                  Expulsar do coletivo
                </button>
              )}
            </div>
          </div>
        )}

        {confirmAction === 'expel' && memberMenu && (
          <div
            className="overlay"
            role="alertdialog"
            aria-modal="true"
            aria-label="Expulsar membro"
          >
            <button
              type="button"
              className="overlay-backdrop"
              onClick={() => setConfirmAction(null)}
              aria-label="Cancelar"
            />
            <div className="sheet">
              <span className="sheet-handle" aria-hidden="true" />
              <header className="sheet-header">
                <h2>Expulsar {memberMenu.name}?</h2>
              </header>
              <p className="muted">A pessoa sai do coletivo e perde o cargo que tiver aqui.</p>
              <div className="coletivo-confirm-actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => setConfirmAction(null)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn btn--danger"
                  onClick={() => {
                    expelColetivoMember(coletivo.id, memberMenu.uid);
                    setConfirmAction(null);
                    setMemberMenu(null);
                  }}
                >
                  Expulsar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="page page--coletivo">
      <button type="button" className="back-btn" onClick={() => openColetivo(null)}>
        <ChevronLeftIcon size={20} /> Coletivos
      </button>
      <div
        className={`coletivo-banner${bannerUrl ? '' : ' is-default'}${isOwner ? ' is-editable' : ''}`}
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
        style={
          bannerUrl ? { backgroundImage: `url(${lightImageUrl(bannerUrl, 1200)})` } : undefined
        }
      >
        {isMember && (
          <button
            type="button"
            className="coletivo-gear-btn"
            aria-label="Configurações do coletivo"
            onClick={(e) => {
              e.stopPropagation();
              openSettings();
            }}
          >
            <GearIcon size={20} />
            {canModerate && pendingRequests.length > 0 && (
              <span className="coletivo-gear-dot" aria-hidden="true" />
            )}
          </button>
        )}
        {isOwner && (
          <PhotoCameraButton
            label="Alterar banner do coletivo"
            onClick={() => setPhotoSheet('bannerUrl')}
          />
        )}
      </div>
      <header className="coletivo-head">
        <div className="coletivo-head-top">
          <span className="coletivo-head-avatar photo-edit-wrap">
            <Avatar
              name={coletivo.name}
              hue={coletivo.hue}
              photoUrl={photoUrl || undefined}
              size={72}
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
          {/* Membro não tem botão "Participando": sair fica nas configurações. */}
          {!isMember && me && (
            <button
              type="button"
              className={`btn btn--small coletivo-join-btn ${coletivo.requestedByMe ? 'btn--ghost' : 'btn--primary'}`}
              onClick={() => toggleJoinColetivo(coletivo.id)}
            >
              {coletivo.isPrivate
                ? coletivo.requestedByMe
                  ? 'Solicitado'
                  : 'Solicitar entrar'
                : 'Entrar'}
            </button>
          )}
        </div>
        <div className="coletivo-head-info">
          <div className="coletivo-title-row">
            <h1>
              {coletivo.name}
              {coletivo.isPrivate && (
                <span className="coletivo-private-tag">
                  <LockIcon size={13} /> Privado
                </span>
              )}
            </h1>
          </div>
          {coletivo.description && <p className="muted">{coletivo.description}</p>}
          {canSeeContent ? (
            <button
              type="button"
              className="members-link"
              onClick={() => setShowMembers(true)}
              aria-label={`Ver os ${coletivo.memberUids.length} membros`}
            >
              {coletivo.memberUids.length} membros
            </button>
          ) : (
            <span className="members-link">{coletivo.memberUids.length} membros</span>
          )}
        </div>
      </header>

      {!canSeeContent ? (
        <p className="muted empty-note coletivo-private-note">
          <LockIcon size={18} /> Este coletivo é privado. Solicite entrar para ver os posts.
        </p>
      ) : (
        <>
          {/* Barra de criar só pra quem já está dentro do grupo (membro);
              fora/não-membro não vê barra de postar. */}
          {isMember && <CreateBar coletivoId={coletivo.id} dividerAbove />}

          {coletivoPosts.length === 0 && <p className="muted empty-note">Nenhum post ainda.</p>}
          {coletivoPosts.map((post) => (
            <PostCard key={post.id} post={post} showColetivoRole />
          ))}
        </>
      )}

      {settingsOpen && isMember && (
        <div
          className="overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Configurações do coletivo"
        >
          <button
            type="button"
            className="overlay-backdrop"
            onClick={() => setSettingsOpen(false)}
            aria-label="Fechar"
          />
          <div className="sheet">
            <span className="sheet-handle" aria-hidden="true" />
            <header className="sheet-header">
              <h2>Configurações do coletivo</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSettingsOpen(false)}
                aria-label="Fechar"
              >
                <XIcon size={20} />
              </button>
            </header>

            {isOwner ? (
              <form
                className="form coletivo-settings-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!editName.trim()) return;
                  updateColetivo(coletivo.id, {
                    name: editName.trim(),
                    description: editDescription.trim(),
                  });
                  showToast('Coletivo atualizado!');
                }}
              >
                <label>
                  Nome
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={60}
                  />
                </label>
                <label>
                  Descrição
                  <textarea
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    rows={3}
                    maxLength={300}
                  />
                </label>
                <button type="submit" className="btn btn--primary btn--small">
                  Salvar
                </button>
                <div className="coletivo-settings-media">
                  <button
                    type="button"
                    className="btn btn--ghost btn--small"
                    onClick={() => setPhotoSheet('photoUrl')}
                  >
                    Foto do coletivo
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--small"
                    onClick={() => setPhotoSheet('bannerUrl')}
                  >
                    Banner do coletivo
                  </button>
                </div>
                <div className="switch-row">
                  <span>
                    <strong>Grupo privado</strong>
                    <small>
                      Quem quiser entrar precisa ser aprovado por você ou um administrador
                    </small>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(coletivo.isPrivate)}
                    aria-label="Grupo privado"
                    className={`switch${coletivo.isPrivate ? ' is-on' : ''}`}
                    onClick={() => updateColetivo(coletivo.id, { isPrivate: !coletivo.isPrivate })}
                  >
                    <span />
                  </button>
                </div>
              </form>
            ) : (
              <p className="muted">
                {canModerate
                  ? 'Você é administrador: pode aprovar solicitações e expulsar membros.'
                  : 'Só o dono do coletivo edita as configurações.'}
              </p>
            )}

            {canModerate && pendingRequests.length > 0 && (
              <section aria-label="Solicitações para entrar" className="coletivo-requests">
                <h3>Solicitações para entrar</h3>
                {pendingRequests.map((user) => (
                  <div key={user.uid} className="list-row coletivo-member-row">
                    <button
                      type="button"
                      className="coletivo-member-main"
                      onClick={() => openProfile(user.uid)}
                    >
                      <Avatar
                        name={user.name}
                        hue={user.bannerHue}
                        photoUrl={user.photoUrl}
                        size={42}
                      />
                      <span className="list-row-main">
                        <strong>{user.name}</strong>
                        <small>@{user.username}</small>
                      </span>
                    </button>
                    <span className="coletivo-request-actions">
                      <button
                        type="button"
                        className="btn btn--primary btn--small"
                        onClick={() => decideJoinRequest(coletivo.id, user.uid, true)}
                      >
                        Aprovar
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--small"
                        onClick={() => decideJoinRequest(coletivo.id, user.uid, false)}
                      >
                        Recusar
                      </button>
                    </span>
                  </div>
                ))}
              </section>
            )}

            {/* Última opção das configurações: sair do grupo. */}
            {isOwner ? (
              <p className="muted coletivo-leave-note">
                Você criou este coletivo. Para sair, é preciso excluir ou transferir o grupo.
              </p>
            ) : (
              <button
                type="button"
                className="coletivo-menu-item coletivo-menu-item--danger coletivo-leave-btn"
                onClick={() => setConfirmAction('leave')}
              >
                Sair do grupo
              </button>
            )}
          </div>
        </div>
      )}

      {confirmAction === 'leave' && (
        <div className="overlay" role="alertdialog" aria-modal="true" aria-label="Sair do grupo">
          <button
            type="button"
            className="overlay-backdrop"
            onClick={() => setConfirmAction(null)}
            aria-label="Cancelar"
          />
          <div className="sheet">
            <span className="sheet-handle" aria-hidden="true" />
            <header className="sheet-header">
              <h2>Sair do {coletivo.name}?</h2>
            </header>
            <p className="muted">Você perde o acesso aos posts e o cargo que tiver aqui.</p>
            <div className="coletivo-confirm-actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setConfirmAction(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => {
                  leaveColetivo(coletivo.id);
                  setConfirmAction(null);
                  setSettingsOpen(false);
                }}
              >
                Sair do grupo
              </button>
            </div>
          </div>
        </div>
      )}

      {isOwner && photoSheet && (
        <PhotoEditorSheet
          title={photoSheet === 'photoUrl' ? 'Foto do coletivo' : 'Banner do coletivo'}
          currentUrl={(photoSheet === 'photoUrl' ? photoUrl : bannerUrl) || undefined}
          aspect={photoSheet === 'photoUrl' ? 1 : 3}
          round={photoSheet === 'photoUrl'}
          onClose={() => setPhotoSheet(null)}
          onSaveFile={async (file) => {
            setPublishing({ label: 'Enviando foto', percent: 0 });
            try {
              const url = await uploadOrDataUrl(me?.uid, 'profile', file, true, (percent) =>
                setPublishing({ label: 'Enviando foto', percent }),
              );
              await saveColetivoImage(photoSheet, url);
              showToast(photoSheet === 'photoUrl' ? 'Foto atualizada!' : 'Banner atualizado!');
            } finally {
              setPublishing(null);
            }
          }}
          onRemove={async () => {
            await saveColetivoImage(photoSheet, '');
            showToast(photoSheet === 'photoUrl' ? 'Foto removida' : 'Banner removido');
          }}
        />
      )}
    </div>
  );
}

function ChatView({ conversationId }: { conversationId: string }) {
  const {
    conversations,
    users,
    me,
    posts,
    openConversation,
    markConversationRead,
    sendChatMessage,
    openProfile,
    onlineUids,
    coletivos,
    openColetivo,
  } = useApp();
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
    let baseline = vv.height;
    const update = () => {
      baseline = Math.max(baseline, vv.height);
      // O Chrome desloca a área visível (offsetTop) quando o teclado sobe:
      // sem acompanhar esse deslocamento, a caixa de mensagem flutua no
      // meio da tela com um vazio embaixo (print do Ricardo).
      document.documentElement.style.setProperty('--chat-vh', `${vv.height}px`);
      document.documentElement.style.setProperty('--chat-offset', `${vv.offsetTop}px`);
      setKeyboardOpen(baseline - vv.height > 120);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      document.documentElement.style.removeProperty('--chat-vh');
      document.documentElement.style.removeProperty('--chat-offset');
    };
  }, []);

  // Conversa aberta na tela = lida: marca de novo a cada mensagem nova
  // para o outro lado ver o visualizado na hora.
  useEffect(() => {
    if (messageCount > 0) markConversationRead(conversationId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, messageCount]);

  // Ao abrir a conversa e ao enviar/receber, rola para a última mensagem.
  useEffect(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [conversationId, messageCount, keyboardOpen]);

  if (!conv) return null;
  const other = users[conv.otherUid];
  const pinnedColetivo = other?.pinnedColetivoId
    ? coletivos.find((c) => c.id === other.pinnedColetivoId)
    : undefined;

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
          online={onlineUids.has(other.uid)}
          onClick={() => openProfile(other.uid)}
        />
        <div>
          <span className="name-with-pinned">
            <strong>{other.name}</strong>
            {pinnedColetivo && (
              <ColetivoAvatar
                name={pinnedColetivo.name}
                hue={pinnedColetivo.hue}
                photoUrl={pinnedColetivo.photoUrl || undefined}
                size={24}
                onClick={() => openColetivo(pinnedColetivo.id)}
              />
            )}
          </span>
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
              <small className="chat-meta">
                {message.timeLabel}
                {mine &&
                  (conv.otherLastReadMs && (message.createdMs ?? 0) <= conv.otherLastReadMs ? (
                    <span className="chat-seen" aria-label="Visualizado">
                      {' '}
                      ✓✓
                    </span>
                  ) : (
                    <span className="chat-sent" aria-label="Enviado">
                      {' '}
                      ✓
                    </span>
                  ))}
              </small>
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
                  {coletivo.isPrivate
                    ? coletivo.requestedByMe
                      ? 'Solicitado'
                      : 'Solicitar'
                    : 'Entrar'}
                </button>
              )}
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
            className="list-row coletivo-container"
            onClick={() => openColetivo(coletivo.id)}
          >
            <ColetivoAvatar
              name={coletivo.name}
              hue={coletivo.hue}
              photoUrl={coletivo.photoUrl}
              size={50}
            />
            <span className="list-row-main">
              <strong>
                {coletivo.name}
                {coletivo.isPrivate ? ' • Privado' : ''}
              </strong>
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
