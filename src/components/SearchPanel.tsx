import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../app/store';
import { normalizeSearch } from '../lib/format';
import type { Post } from '../types';
import { Avatar, ColetivoAvatar } from './Avatar';
import { SearchIcon, XIcon } from './icons';

const HISTORY_KEY = 'zonadub-search-history';
const PLACEHOLDER_WORDS = ['eventos', 'conversas', 'locais', 'perfil', 'coletivos', 'posts', 'tunes'];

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
const HISTORY_LIMIT = 8;

function loadHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').slice(0, HISTORY_LIMIT)
      : [];
  } catch {
    return [];
  }
}

function saveHistory(history: string[]) {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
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
 * e pessoas. Campo vazio mostra só o histórico (Recentes).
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
  const [history, setHistory] = useState<string[]>(loadHistory);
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
        matches(`${f.title} ${f.venueName} ${f.neighborhood} ${f.zone} ${f.dateLabel} ${f.address ?? ''}`),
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

  const remember = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setHistory((prev) => {
      const next = [
        clean,
        ...prev.filter((item) => normalizeSearch(item) !== normalizeSearch(clean)),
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

  const choose = (navigate: () => void) => {
    remember(query);
    close();
    navigate();
  };

  const removeFromHistory = (term: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item !== term);
      saveHistory(next);
      return next;
    });
  };

  const showPanel = open && (q !== '' || history.length > 0);

  return (
    <div className="header-search" ref={containerRef}>
      <form
        className="search-field search-field--header"
        onSubmit={(e) => {
          e.preventDefault();
          remember(query);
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
            {!q && history.length > 0 && (
              <section aria-label="Pesquisas recentes">
                <h2 className="section-label">Recentes</h2>
                {history.map((term) => (
                  <div key={term} className="history-row">
                    <button
                      type="button"
                      className="history-term"
                      onClick={() => {
                        setQuery(term);
                        inputRef.current?.focus();
                      }}
                    >
                      <SearchIcon size={17} />
                      <span>{term}</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => removeFromHistory(term)}
                      aria-label={`Excluir "${term}" do histórico`}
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
                      choose(() =>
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
                      onClick={() => choose(() => goToPost(post.id))}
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
                      choose(() => {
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
                      choose(() => {
                        setTab('coletivos');
                        openColetivo(coletivo.id);
                      })
                    }
                  >
                    <ColetivoAvatar name={coletivo.name} hue={coletivo.hue} photoUrl={coletivo.photoUrl} size={44} />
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
                    onClick={() => choose(() => goToFlyer(flyer))}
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
                    onClick={() => choose(() => goToVenue(venue.id))}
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
