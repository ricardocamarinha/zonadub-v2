import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../app/store';
import { normalizeSearch } from '../lib/format';
import type { Coletivo, Post, UserProfile } from '../types';
import { Avatar, ColetivoAvatar } from './Avatar';
import { SearchIcon, XIcon } from './icons';
import { VertenteChip, VertenteFilter } from './Vertente';
import type { Vertente } from '../lib/vertentes';

const HISTORY_KEY = 'zonadub-search-history';
// Busca geral só por perfil, tune e coletivos.
const PLACEHOLDER_WORDS = ['perfil', 'tunes', 'coletivos'];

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
 * Recente estilo Instagram: guarda o ITEM aberto (perfil, coletivo ou
 * tune), nunca o texto digitado. O snapshot (foto/nome/@/rótulo) mostra a
 * linha mesmo antes de os dados carregarem; quando a entidade existe, a
 * exibição é atualizada com os dados atuais e o clique navega pelo id,
 * igual ao resultado da busca.
 */
type RecentKind = 'profile' | 'coletivo' | 'tune';

interface RecentItem {
  kind: RecentKind;
  id: string;
  title: string;
  subtitle: string;
  photoUrl?: string;
  hue?: number;
}

const RECENT_KINDS: RecentKind[] = ['profile', 'coletivo', 'tune'];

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
  return { ...item, photoUrl: persistableUrl(item.photoUrl) };
}

function loadHistory(): RecentItem[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const items = parsed.filter(isRecentItem).map(sanitizeRecent).slice(0, HISTORY_LIMIT);
    // Recentes antigos de post/conversa/local/flyer (busca não cobre mais)
    // e o formato de textos digitados saem do storage na primeira leitura.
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

/**
 * Pesquisa geral: input centralizado no header, com painel suspenso logo
 * abaixo dele. Busca só perfil, tune e coletivos (post e mensagem têm
 * busca própria fora daqui). Campo vazio mostra os Recentes: itens
 * abertos (foto/nome/@), não o texto digitado — clicar reabre, X remove.
 */
export function HeaderSearch() {
  const { users, posts, coletivos, me, blocked, setTab, openProfile, openColetivo, goToPost } =
    useApp();
  const [query, setQuery] = useState('');
  const [vertente, setVertente] = useState<Vertente | null>(null);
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
    if (!q && !vertente) return null;
    const matches = (text: string) => !q || normalizeSearch(text).includes(q);

    const people = q
      ? Object.values(users)
          .filter(
            (u) =>
              u.username && !blocked.has(u.uid) && matches(`${u.name} @${u.username} ${u.bio}`),
          )
          .slice(0, 5)
      : [];

    const tunes = posts
      .filter((post) => {
        if (post.kind !== 'tune' || !post.tune || blocked.has(post.authorUid)) return false;
        if (vertente && post.tune.vertente !== vertente) return false;
        const author = users[post.authorUid];
        return matches(
          `${post.tune.title} ${post.tune.artist} ${post.tune.vertente ?? ''} ${author ? `${author.name} @${author.username}` : ''}`,
        );
      })
      .slice(0, 6);

    const foundColetivos = q
      ? coletivos.filter((c) => matches(`${c.name} ${c.description}`)).slice(0, 5)
      : [];

    return {
      people,
      tunes,
      foundColetivos,
      total: people.length + tunes.length + foundColetivos.length,
    };
  }, [q, vertente, users, posts, coletivos, blocked]);

  // Snapshots dos recentes, um por tipo de resultado.
  const profileRecent = (user: UserProfile): RecentItem => ({
    kind: 'profile',
    id: user.uid,
    title: user.name,
    subtitle: `@${user.username}`,
    photoUrl: user.photoUrl,
    hue: user.bannerHue,
  });
  const tuneRecent = (post: Post): RecentItem => {
    const author = users[post.authorUid];
    return {
      kind: 'tune',
      id: post.id,
      title: post.tune ? `${post.tune.title} — ${post.tune.artist}` : 'Tune',
      subtitle: `Tune${author ? ` • @${author.username}` : ''}`,
      photoUrl: post.tune?.coverUrl,
      hue: post.tune?.coverHue ?? author?.bannerHue,
    };
  };
  const coletivoRecent = (coletivo: Coletivo): RecentItem => ({
    kind: 'coletivo',
    id: coletivo.id,
    title: coletivo.name,
    subtitle: `Coletivo • ${coletivo.memberUids.length} membros`,
    photoUrl: coletivo.photoUrl,
    hue: coletivo.hue,
  });

  /**
   * Linha do recente pronta p/ mostrar/clicar: atualiza foto/nome/rótulo
   * com a entidade atual quando ela existe e navega igual ao resultado.
   * Sem entidade (ainda carregando ou saiu da lista), vale o snapshot.
   * Perfil/tune de conta bloqueada some da lista.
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
      case 'tune': {
        const post = posts.find((postItem) => postItem.id === item.id);
        if (post && blocked.has(post.authorUid)) return null;
        return {
          item: post ? tuneRecent(post) : item,
          navigate: () => goToPost(item.id),
        };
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
    setVertente(null);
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

  const showPanel = open;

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
          placeholder="Pesquisar perfil"
          aria-label="Pesquisa geral: perfil, tune, coletivo"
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
            <VertenteFilter value={vertente} onChange={setVertente} />
            {!q && !vertente && recents.length > 0 && (
              <section aria-label="Pesquisas recentes">
                <h2 className="section-label">Recentes</h2>
                {recents.map(({ item, navigate }) => (
                  <div key={`${item.kind}:${item.id}`} className="history-row recent-row">
                    <button
                      type="button"
                      className="list-row recent-item"
                      onClick={() => choose(item, navigate)}
                    >
                      {item.kind === 'profile' ? (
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
                          🎵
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
              <p className="muted empty-note">
                {vertente && !q
                  ? `Nenhuma tune de ${vertente} ainda. Toca na vertente de novo pra ver todas.`
                  : `Nada encontrado para “${query.trim()}”.`}
              </p>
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

            {results && results.tunes.length > 0 && (
              <section aria-label="Tunes">
                <h2 className="section-label">Tunes</h2>
                {results.tunes.map((post) => {
                  const author = users[post.authorUid];
                  return (
                    <button
                      key={post.id}
                      type="button"
                      className="list-row"
                      onClick={() => choose(tuneRecent(post), () => goToPost(post.id))}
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
                        <span className="tune-title-row">
                          <VertenteChip vertente={post.tune?.vertente} />
                          <strong className="search-snippet">
                            {post.tune ? `${post.tune.title} — ${post.tune.artist}` : 'Tune'}
                          </strong>
                        </span>
                        <small>
                          Tune{author ? ` • @${author.username}` : ''} • {post.createdLabel}
                        </small>
                      </span>
                    </button>
                  );
                })}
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
          </div>
        </div>
      )}
    </div>
  );
}
