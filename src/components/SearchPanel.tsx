import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../app/store';
import { normalizeSearch } from '../lib/format';
import type { Coletivo, Conversation, Flyer, Post, UserProfile, Venue } from '../types';
import { Avatar, ColetivoAvatar } from './Avatar';
import { SearchIcon, XIcon } from './icons';

const HISTORY_KEY = 'zonadub-search-history';
const PLACEHOLDER_WORDS = [
  'eventos',
  'conversas',
  'locais',
  'perfil',
  'coletivos',
  'posts',
  'tunes',
];

/**
 * Placeholder com efeito de digitação: "Pesquisar " + palavra que digita,
 * apaga e troca. Atualiza direto no DOM (sem estado), então a animação
 * não re-renderiza a busca nem o header a cada letra.
 */
function useTypingPlaceholder(
  inputRef: React.RefObject<HTMLInputElement | null>,
  active: boolean,
): void {
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    if (!active) {
      input.placeholder = `Pesquisar ${PLACEHOLDER_WORDS[0]}`;
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      input.placeholder = `Pesquisar ${PLACEHOLDER_WORDS[0]}`;
      return;
    }
    let word = 0;
    let chars = 0;
    let deleting = false;
    let timer = 0;
    const tick = () => {
      const current = PLACEHOLDER_WORDS[word];
      if (!deleting) {
        chars += 1;
        input.placeholder = `Pesquisar ${current.slice(0, chars)}`;
        if (chars === current.length) {
          deleting = true;
          timer = window.setTimeout(tick, 1500);
          return;
        }
        timer = window.setTimeout(tick, 95);
      } else {
        chars -= 1;
        input.placeholder = `Pesquisar ${current.slice(0, Math.max(chars, 0))}`;
        if (chars <= 0) {
          deleting = false;
          word = (word + 1) % PLACEHOLDER_WORDS.length;
          timer = window.setTimeout(tick, 380);
          return;
        }
        timer = window.setTimeout(tick, 45);
      }
    };
    timer = window.setTimeout(tick, 350);
    return () => window.clearTimeout(timer);
  }, [inputRef, active]);
}
const HISTORY_LIMIT = 10;

/**
 * Recente estilo Instagram: guarda o ITEM aberto (perfil, coletivo, post,
 * tune, local, flyer ou conversa), nunca o texto digitado. O snapshot
 * (foto/nome/@/rótulo) mostra a linha mesmo antes de os dados carregarem;
 * quando a entidade existe, a exibição é atualizada com os dados atuais e
 * o clique navega pelo id, igual ao resultado da busca.
 */
type RecentKind = 'profile' | 'coletivo' | 'post' | 'tune' | 'venue' | 'flyer' | 'conversation';

interface RecentItem {
  kind: RecentKind;
  id: string;
  title: string;
  subtitle: string;
  photoUrl?: string;
  hue?: number;
  /** Só flyer: snapshot p/ reabrir no mapa mesmo se saiu da lista da semana. */
  flyer?: Flyer;
}

const RECENT_KINDS: RecentKind[] = [
  'profile',
  'coletivo',
  'post',
  'tune',
  'venue',
  'flyer',
  'conversation',
];

function isRecentItem(value: unknown): value is RecentItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<RecentItem>;
  return (
    typeof item.kind === 'string' &&
    RECENT_KINDS.includes(item.kind as RecentKind) &&
    typeof item.id === 'string' &&
    item.id !== '' &&
    typeof item.title === 'string' &&
    typeof item.subtitle === 'string'
  );
}

/** blob: morre no reload e data: gigante estoura o localStorage. */
function persistableUrl(url?: string): string | undefined {
  if (!url || url.startsWith('blob:')) return undefined;
  if (url.startsWith('data:') && url.length > 50_000) return undefined;
  return url;
}

function sanitizeRecent(item: RecentItem): RecentItem {
  return {
    ...item,
    photoUrl: persistableUrl(item.photoUrl),
    flyer: item.flyer
      ? { ...item.flyer, imageUrl: persistableUrl(item.flyer.imageUrl) }
      : undefined,
  };
}

function loadHistory(): RecentItem[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const items = parsed.filter(isRecentItem).map(sanitizeRecent).slice(0, HISTORY_LIMIT);
    // Formato antigo era lista de textos digitados: não vira item, então
    // limpa do storage na primeira leitura.
    if (items.length !== parsed.length) saveHistory(items);
    return items;
  } catch {
    return [];
  }
}

function saveHistory(history: RecentItem[]) {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history.map(sanitizeRecent)));
  } catch {
    // Sem localStorage (arquivo local restrito), o histórico vale só na sessão.
  }
}

function postKindLabel(post: Post): string {
  switch (post.kind) {
    case 'tune':
      return 'Tune';
    case 'photo':
      return 'Foto';
    case 'video':
      return 'Vídeo';
    default:
      return 'Post';
  }
}

function postTitle(post: Post): string {
  if (post.tune) return `${post.tune.title} — ${post.tune.artist}`;
  if (post.flyer) return post.flyer.title;
  return post.text || post.mediaLabel || 'Post';
}

/**
 * Pesquisa geral: input centralizado no header, com painel suspenso logo
 * abaixo dele. Busca posts, conversas/mensagens, locais/eventos, coletivos
 * e pessoas. Campo vazio mostra os Recentes: itens abertos (foto/nome/@),
 * não o texto digitado — clicar reabre o item, X remove.
 */
export function HeaderSearch() {
  const {
    users,
    posts,
    flyers,
    venues,
    coletivos,
    conversations,
    me,
    blocked,
    setTab,
    openProfile,
    openColetivo,
    openConversation,
    goToVenue,
    goToFlyer,
    goToPost,
  } = useApp();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [history, setHistory] = useState<RecentItem[]>(loadHistory);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useTypingPlaceholder(inputRef, !focused && !query);

  // Fecha ao tocar fora do input/painel ou apertar Esc.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  const q = normalizeSearch(query);

  const results = useMemo(() => {
    if (!q) return null;
    const matches = (text: string) => normalizeSearch(text).includes(q);

    const people = Object.values(users)
      .filter(
        (u) => u.username && !blocked.has(u.uid) && matches(`${u.name} @${u.username} ${u.bio}`),
      )
      .slice(0, 5);

    const foundPosts = posts
      .filter((post) => {
        if (blocked.has(post.authorUid)) return false;
        const author = users[post.authorUid];
        const coletivo = post.coletivoId
          ? coletivos.find((c) => c.id === post.coletivoId)
          : undefined;
        const haystack = [
          post.text,
          post.mediaLabel ?? '',
          post.tune ? `${post.tune.title} ${post.tune.artist}` : '',
          post.flyer
            ? `${post.flyer.title} ${post.flyer.venueName} ${post.flyer.neighborhood} ${post.flyer.zone}`
            : '',
          author ? `${author.name} @${author.username}` : '',
          coletivo?.name ?? '',
          ...post.comments.map((c) => c.text),
        ].join(' ');
        return matches(haystack);
      })
      .slice(0, 6);

    const foundConversations = conversations
      .map((conv) => {
        const other = users[conv.otherUid];
        const matchingMessage = conv.messages.find((m) => {
          if (m.text && matches(m.text)) return true;
          if (m.flyer && matches(`${m.flyer.title} ${m.flyer.venueName}`)) return true;
          if (m.postId) {
            const shared = posts.find((p) => p.id === m.postId);
            if (shared && matches(`${postTitle(shared)} ${shared.text}`)) return true;
          }
          return false;
        });
        const personMatches = other ? matches(`${other.name} @${other.username}`) : false;
        if (!other || (!personMatches && !matchingMessage)) return null;
        const last = conv.messages[conv.messages.length - 1];
        const snippet =
          matchingMessage?.text ??
          (matchingMessage?.flyer
            ? `Flyer: ${matchingMessage.flyer.title}`
            : last?.flyer
              ? 'Flyer compartilhado'
              : last?.postId
                ? 'Post compartilhado'
                : (last?.text ?? ''));
        return { conv, other, snippet };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .slice(0, 5);

    const foundColetivos = coletivos
      .filter((c) => matches(`${c.name} ${c.description}`))
      .slice(0, 5);

    const foundVenues = venues
      .filter((v) =>
        matches(
          `${v.name} @${v.username} ${v.neighborhood} ${v.zone} ${v.address} ${v.type} ${v.nextEvent ?? ''}`,
        ),
      )
      .slice(0, 5);

    const foundFlyers = flyers
      .filter((f) =>
        matches(
          `${f.title} ${f.venueName} ${f.neighborhood} ${f.zone} ${f.dateLabel} ${f.address ?? ''}`,
        ),
      )
      .slice(0, 5);

    const total =
      people.length +
      foundPosts.length +
      foundConversations.length +
      foundColetivos.length +
      foundVenues.length +
      foundFlyers.length;

    return {
      people,
      foundPosts,
      foundConversations,
      foundColetivos,
      foundVenues,
      foundFlyers,
      total,
    };
  }, [q, users, posts, flyers, venues, coletivos, conversations, blocked]);

  // Snapshots dos recentes, um por tipo de resultado.
  const profileRecent = (user: UserProfile): RecentItem => ({
    kind: 'profile',
    id: user.uid,
    title: user.name,
    subtitle: `@${user.username}`,
    photoUrl: user.photoUrl,
    hue: user.bannerHue,
  });
  const postRecent = (post: Post): RecentItem => {
    const author = users[post.authorUid];
    return {
      kind: post.kind === 'tune' ? 'tune' : 'post',
      id: post.id,
      title: postTitle(post),
      subtitle: `${postKindLabel(post)}${author ? ` • @${author.username}` : ''}`,
      // Só imagem de verdade vira miniatura (mediaUrl de vídeo não).
      photoUrl:
        post.tune?.coverUrl ??
        (post.kind === 'photo' ? post.mediaUrl : undefined) ??
        post.flyer?.imageUrl,
      hue: post.tune?.coverHue ?? post.mediaHue ?? author?.bannerHue,
    };
  };
  const conversationRecent = (
    conv: Conversation,
    other: UserProfile,
    snippet: string,
  ): RecentItem => ({
    kind: 'conversation',
    id: conv.id,
    title: other.name,
    subtitle: snippet ? `Conversa • ${snippet}` : `Conversa • @${other.username}`,
    photoUrl: other.photoUrl,
    hue: other.bannerHue,
  });
  const coletivoRecent = (coletivo: Coletivo): RecentItem => ({
    kind: 'coletivo',
    id: coletivo.id,
    title: coletivo.name,
    subtitle: `Coletivo • ${coletivo.memberUids.length} membros`,
    photoUrl: coletivo.photoUrl,
    hue: coletivo.hue,
  });
  const venueRecent = (venue: Venue): RecentItem => ({
    kind: 'venue',
    id: venue.id,
    title: venue.name,
    subtitle: `Local • @${venue.username} • ${venue.neighborhood} • ${venue.zone}`,
    photoUrl: venue.photoUrl,
    hue: venue.hue,
  });
  const flyerRecent = (flyer: Flyer): RecentItem => ({
    kind: 'flyer',
    id: flyer.id,
    title: flyer.title,
    subtitle: `Flyer • ${flyer.dateLabel} • ${flyer.venueName} — ${flyer.neighborhood}`,
    photoUrl: flyer.imageUrl,
    hue: flyer.hue,
    flyer,
  });

  /**
   * Linha do recente pronta p/ mostrar/clicar: atualiza foto/nome/rótulo
   * com a entidade atual quando ela existe e navega igual ao resultado.
   * Sem entidade (ainda carregando ou saiu da lista), vale o snapshot.
   * Perfil/post de conta bloqueada some da lista.
   */
  const resolveRecent = (item: RecentItem): { item: RecentItem; navigate: () => void } | null => {
    switch (item.kind) {
      case 'profile': {
        if (blocked.has(item.id)) return null;
        const user = users[item.id];
        return {
          item: user ? profileRecent(user) : item,
          navigate: () => (item.id === me?.uid ? setTab('profile') : openProfile(item.id)),
        };
      }
      case 'coletivo': {
        const coletivo = coletivos.find((c) => c.id === item.id);
        return {
          item: coletivo ? coletivoRecent(coletivo) : item,
          navigate: () => {
            setTab('coletivos');
            openColetivo(item.id);
          },
        };
      }
      case 'post':
      case 'tune': {
        const post = posts.find((postItem) => postItem.id === item.id);
        if (post && blocked.has(post.authorUid)) return null;
        return {
          item: post ? postRecent(post) : item,
          navigate: () => goToPost(item.id),
        };
      }
      case 'conversation': {
        const conv = conversations.find((c) => c.id === item.id);
        const other = conv ? users[conv.otherUid] : undefined;
        const last = conv?.messages[conv.messages.length - 1];
        const snippet =
          last?.text ??
          (last?.flyer ? `Flyer: ${last.flyer.title}` : last?.postId ? 'Post compartilhado' : '');
        return {
          item: conv && other ? conversationRecent(conv, other, snippet) : item,
          navigate: () => {
            setTab('coletivos');
            openConversation(item.id);
          },
        };
      }
      case 'venue': {
        const venue = venues.find((v) => v.id === item.id);
        return {
          item: venue ? venueRecent(venue) : item,
          navigate: () => goToVenue(item.id),
        };
      }
      case 'flyer': {
        const flyer = flyers.find((f) => f.id === item.id) ?? item.flyer;
        if (!flyer) return null;
        return { item: flyerRecent(flyer), navigate: () => goToFlyer(flyer) };
      }
    }
  };

  const recents = history
    .map(resolveRecent)
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const remember = (item: RecentItem) => {
    setHistory((prev) => {
      const next = [
        sanitizeRecent(item),
        ...prev.filter((entry) => !(entry.kind === item.kind && entry.id === item.id)),
      ].slice(0, HISTORY_LIMIT);
      saveHistory(next);
      return next;
    });
  };

  const close = () => {
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
  };

  /** Abrir um resultado guarda o item nos recentes e navega. */
  const choose = (item: RecentItem, navigate: () => void) => {
    remember(item);
    close();
    navigate();
  };

  const removeFromHistory = (item: RecentItem) => {
    setHistory((prev) => {
      const next = prev.filter((entry) => !(entry.kind === item.kind && entry.id === item.id));
      saveHistory(next);
      return next;
    });
  };

  const showPanel = open && (q !== '' || recents.length > 0);

  return (
    <div className="header-search" ref={containerRef}>
      <form
        className="search-field search-field--header"
        onSubmit={(e) => {
          // Enter não guarda o texto: recente é só o item aberto.
          e.preventDefault();
        }}
      >
        <SearchIcon size={18} />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            setOpen(true);
            setFocused(true);
          }}
          onBlur={() => setFocused(false)}
          placeholder="Pesquisar eventos"
          aria-label="Pesquisa geral: post, conversa, local, coletivo, pessoa"
          autoComplete="off"
          enterKeyHint="search"
        />
        {query && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Limpar pesquisa"
          >
            <XIcon size={16} />
          </button>
        )}
      </form>

      {showPanel && (
        <div className="search-dropdown" role="dialog" aria-label="Pesquisa geral">
          <div className="search-results">
            {!q && recents.length > 0 && (
              <section aria-label="Pesquisas recentes">
                <h2 className="section-label">Recentes</h2>
                {recents.map(({ item, navigate }) => (
                  <div key={`${item.kind}:${item.id}`} className="history-row recent-row">
                    <button
                      type="button"
                      className="list-row recent-item"
                      onClick={() => choose(item, navigate)}
                    >
                      {item.kind === 'profile' || item.kind === 'conversation' ? (
                        <Avatar
                          name={item.title}
                          hue={item.hue ?? 140}
                          photoUrl={item.photoUrl}
                          size={44}
                        />
                      ) : item.kind === 'coletivo' ? (
                        <ColetivoAvatar
                          name={item.title}
                          hue={item.hue ?? 140}
                          photoUrl={item.photoUrl}
                          size={44}
                        />
                      ) : item.photoUrl ? (
                        <img
                          className="recent-thumb-img"
                          src={item.photoUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <span
                          className="venue-thumb"
                          style={{ background: `hsl(${item.hue ?? 140} 65% 40%)` }}
                          aria-hidden="true"
                        >
                          {item.kind === 'flyer'
                            ? '🎟️'
                            : item.kind === 'venue'
                              ? '🔊'
                              : item.kind === 'tune'
                                ? '🎵'
                                : '💬'}
                        </span>
                      )}
                      <span className="list-row-main">
                        <strong>{item.title}</strong>
                        <small>{item.subtitle}</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn recent-remove"
                      onClick={() => removeFromHistory(item)}
                      aria-label={`Excluir "${item.title}" dos recentes`}
                    >
                      <XIcon size={16} />
                    </button>
                  </div>
                ))}
              </section>
            )}
            {results && results.total === 0 && (
              <p className="muted empty-note">Nada encontrado para “{query.trim()}”.</p>
            )}

            {results && results.people.length > 0 && (
              <section aria-label="Pessoas">
                <h2 className="section-label">Pessoas</h2>
                {results.people.map((user) => (
                  <button
                    key={user.uid}
                    type="button"
                    className="list-row"
                    onClick={() =>
                      choose(profileRecent(user), () =>
                        user.uid === me?.uid ? setTab('profile') : openProfile(user.uid),
                      )
                    }
                  >
                    <Avatar
                      name={user.name}
                      hue={user.bannerHue}
                      photoUrl={user.photoUrl}
                      size={44}
                    />
                    <span className="list-row-main">
                      <strong>{user.name}</strong>
                      <small>@{user.username}</small>
                    </span>
                  </button>
                ))}
              </section>
            )}

            {results && results.foundPosts.length > 0 && (
              <section aria-label="Posts">
                <h2 className="section-label">Posts</h2>
                {results.foundPosts.map((post) => {
                  const author = users[post.authorUid];
                  return (
                    <button
                      key={post.id}
                      type="button"
                      className="list-row"
                      onClick={() => choose(postRecent(post), () => goToPost(post.id))}
                    >
                      {author && (
                        <Avatar
                          name={author.name}
                          hue={author.bannerHue}
                          photoUrl={author.photoUrl}
                          size={44}
                        />
                      )}
                      <span className="list-row-main">
                        <strong className="search-snippet">{postTitle(post)}</strong>
                        <small>
                          {postKindLabel(post)}
                          {author ? ` • @${author.username}` : ''} • {post.createdLabel}
                        </small>
                      </span>
                    </button>
                  );
                })}
              </section>
            )}

            {results && results.foundConversations.length > 0 && (
              <section aria-label="Conversas e mensagens">
                <h2 className="section-label">Conversas e mensagens</h2>
                {results.foundConversations.map(({ conv, other, snippet }) => (
                  <button
                    key={conv.id}
                    type="button"
                    className="list-row"
                    onClick={() =>
                      choose(conversationRecent(conv, other, snippet), () => {
                        setTab('coletivos');
                        openConversation(conv.id);
                      })
                    }
                  >
                    <Avatar
                      name={other.name}
                      hue={other.bannerHue}
                      photoUrl={other.photoUrl}
                      size={44}
                    />
                    <span className="list-row-main">
                      <strong>{other.name}</strong>
                      <small className="search-snippet">{snippet}</small>
                    </span>
                    {conv.unread > 0 && <span className="badge">{conv.unread}</span>}
                  </button>
                ))}
              </section>
            )}

            {results && results.foundColetivos.length > 0 && (
              <section aria-label="Coletivos">
                <h2 className="section-label">Coletivos</h2>
                {results.foundColetivos.map((coletivo) => (
                  <button
                    key={coletivo.id}
                    type="button"
                    className="list-row"
                    onClick={() =>
                      choose(coletivoRecent(coletivo), () => {
                        setTab('coletivos');
                        openColetivo(coletivo.id);
                      })
                    }
                  >
                    <ColetivoAvatar
                      name={coletivo.name}
                      hue={coletivo.hue}
                      photoUrl={coletivo.photoUrl}
                      size={44}
                    />
                    <span className="list-row-main">
                      <strong>{coletivo.name}</strong>
                      <small>
                        {coletivo.memberUids.length} membros • {coletivo.onlineUids.length} online
                      </small>
                    </span>
                  </button>
                ))}
              </section>
            )}

            {results && (results.foundVenues.length > 0 || results.foundFlyers.length > 0) && (
              <section aria-label="Locais e eventos">
                <h2 className="section-label">Locais e eventos</h2>
                {results.foundFlyers.map((flyer) => (
                  <button
                    key={flyer.id}
                    type="button"
                    className="list-row"
                    onClick={() => choose(flyerRecent(flyer), () => goToFlyer(flyer))}
                  >
                    <span
                      className="venue-thumb"
                      style={{ background: `hsl(${flyer.hue} 65% 40%)` }}
                      aria-hidden="true"
                    >
                      🎟️
                    </span>
                    <span className="list-row-main">
                      <strong>{flyer.title}</strong>
                      <small>
                        {flyer.dateLabel} • {flyer.venueName} — {flyer.neighborhood} • {flyer.zone}
                      </small>
                    </span>
                  </button>
                ))}
                {results.foundVenues.map((venue) => (
                  <button
                    key={venue.id}
                    type="button"
                    className="list-row"
                    onClick={() => choose(venueRecent(venue), () => goToVenue(venue.id))}
                  >
                    <span
                      className="venue-thumb"
                      style={{ background: `hsl(${venue.hue} 65% 40%)` }}
                      aria-hidden="true"
                    >
                      🔊
                    </span>
                    <span className="list-row-main">
                      <strong>{venue.name}</strong>
                      <small>
                        @{venue.username} • {venue.neighborhood} • {venue.zone} • {venue.type}
                      </small>
                    </span>
                  </button>
                ))}
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
