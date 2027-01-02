export type Zone = 'Centro' | 'Zona Sul' | 'Zona Leste' | 'Zona Oeste' | 'Zona Norte';
export type AccountType = 'normal' | 'commercial';
export type Tab = 'home' | 'map' | 'coletivos' | 'mixer' | 'profile';
export type MixerPart = 'deck' | 'sirenes' | 'biblioteca';

export interface UserProfile {
  uid: string;
  name: string;
  username: string; // sem o @
  email?: string;
  photoUrl?: string;
  bio: string;
  bannerHue: number;
  bannerUrl?: string; // capa enviada do celular / Storage; sem ela, vale o degradê do bannerHue
  accountType: AccountType;
  isPrivate: boolean;
  pinnedColetivoId?: string;
  /** Conversas fixadas no topo da lista de mensagens (ids). */
  pinnedConversationIds?: string[];
  /** Coletivos fixados no topo da lista de coletivos (ids). */
  pinnedColetivoIds?: string[];
  pinnedMusic?: {
    title: string;
    artist: string;
    coverUrl?: string; // capa herdada da tune favoritada; sem ela, a pílula mostra o vinil
    coverHue?: number; // cor do miolo do vinil
    tuneId?: string; // tune favoritada escolhida como música fixada
    audioUrl?: string; // arquivo enviado do celular / Storage (ou o áudio da favorita)
    fileName?: string; // nome do arquivo enviado, pra área de upload lembrar dele
    fileSize?: number;
    startSec?: number; // início do trecho de 30s escolhido (estilo Instagram)
  };
  /** Locais fixos favoritados; alimentam o mini mapa pessoal do perfil. */
  favoriteVenueIds?: string[];
  /**
   * Mostrar o mini mapa de favoritos no perfil. Desativado por padrão
   * (ausente = desativado); favoritar o primeiro local ativa sozinho e
   * Configurações → Privacidade pode ocultar de novo.
   */
  showFavoriteMap?: boolean;
  followers: number;
  following: number;
  postsCount: number;
  credits: number;
}

export type PostKind = 'text' | 'photo' | 'video' | 'tune' | 'flyer' | 'playlist';

export interface Tune {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  seed: number; // fallback sintetizado p/ tune sem arquivo
  audioUrl?: string; // arquivo enviado do celular / Storage
  coverHue: number;
  coverUrl?: string; // capa do disco enviada do celular / Storage; sem ela, vale o disco padrão do coverHue
  vertente?: string | null; // vertente do reggae (Roots, Steppa…); uma por tune, opcional
}

export interface Playlist {
  id: string;
  name: string;
  ownerUid: string;
  coverUrl?: string; // sem capa, mosaico 2x2 das capas das 4 primeiras tunes
  tunes: Tune[]; // snapshot: funciona com tune importada e compartilhada
}

export interface Post {
  id: string;
  authorUid: string;
  kind: PostKind;
  text: string;
  mediaHue?: number;
  mediaLabel?: string;
  mediaUrl?: string; // foto/vídeo enviado do celular
  tune?: Tune;
  flyer?: Flyer; // flyer compartilhado num coletivo
  playlist?: Playlist; // playlist compartilhada no feed/coletivo (snapshot)
  coletivoId?: string;
  createdLabel: string;
  likeCount: number;
  likedByMe: boolean;
  /** Visualizações — só posts de vídeo têm. */
  viewCount?: number;
  /** Dono ocultou o número de curtidas deste post (coração continua). */
  hideLikes?: boolean;
  /** Dono ocultou as visualizações deste vídeo. */
  hideViews?: boolean;
  repostCount: number;
  repostedByMe: boolean;
  savedByMe: boolean;
  comments: { id: string; authorUid: string; text: string }[];
  sentToColetivo?: boolean;
}

export interface Flyer {
  id: string;
  authorUid?: string; // quem publicou (modo real; alimenta estatísticas)
  title: string;
  dateLabel: string;
  timeLabel: string;
  /** Local já cadastrado no mapa (pin fixo). Ausente = endereço próprio. */
  venueId?: string;
  venueName: string;
  neighborhood: string;
  zone: Zone;
  /** Endereço informado quando o local não está no mapa (pin temporário). */
  address?: string;
  lat?: number;
  lng?: number;
  /** Início/fim do evento (ISO). O pin temporário expira no endsAt. */
  startsAt?: string;
  endsAt?: string;
  price:
    | { kind: 'free-all-night' }
    | { kind: 'free-until'; until: string; afterPrice: number }
    | { kind: 'paid'; price: number };
  hue: number;
  imageUrl?: string; // arte enviada do celular / Storage; sem ela, vale o degradê + logo
}

export interface Venue {
  id: string;
  ownerUid?: string; // conta comercial dona do local (modo real)
  name: string;
  username: string;
  type: 'Bar' | 'Comércio' | 'Praça';
  address: string;
  neighborhood: string;
  zone: Zone;
  lat: number;
  lng: number;
  socials: { instagram?: string; whatsapp?: string; tiktok?: string };
  nextEvent?: string;
  hue: number;
  photoUrl?: string; // foto do local (upload do comercial / Storage); sem ela, arte do tema
}

export interface Coletivo {
  id: string;
  name: string;
  description: string;
  hue: number;
  /** Quem criou o coletivo. Cada conta só pode criar um. */
  ownerUid?: string;
  photoUrl?: string;
  /** Banner do topo da página do coletivo; sem ele, gradiente da cor do coletivo. */
  bannerUrl?: string;
  memberUids: string[];
  /** Grupo privado: entrar exige solicitação aprovada pelo dono/admin. */
  isPrivate?: boolean;
  /** Administradores: aprovam solicitações e podem expulsar membro comum. */
  adminUids?: string[];
  /** Cargo personalizado (só o nome, ex. "Selector"), por uid. Só o dono define. */
  customRoles?: Record<string, string>;
  /** Uids aguardando aprovação para entrar (grupo privado). */
  joinRequestUids?: string[];
  onlineUids: string[];
  joinedByMe: boolean;
  /** Eu já solicitei entrar (grupo privado); derivado no backend. */
  requestedByMe?: boolean;
}

export interface ChatMessage {
  id: string;
  senderUid: string;
  text?: string;
  /** Citação da mensagem respondida (estilo Instagram): snapshot curto. */
  replyTo?: { id: string; senderUid: string; text: string };
  /** Mensagem excluída pelo autor: vira "Mensagem excluída" pros dois. */
  deleted?: boolean;
  postId?: string;
  flyer?: Flyer; // flyer compartilhado na conversa (snapshot)
  playlist?: Playlist; // playlist compartilhada na conversa (snapshot)
  timeLabel: string;
  createdMs?: number; // epoch p/ comparar com o "visto" do outro lado
}

export interface Conversation {
  id: string;
  otherUid: string;
  unread: number;
  /** Última mensagem enviada/recebida; define a ordem da lista. */
  updatedAt: number;
  updatedLabel: string;
  messages: ChatMessage[];
  /** Epoch da última leitura do OUTRO participante (visualizado ✓✓). */
  otherLastReadMs?: number;
  /** Fixada no topo da lista (preferência minha, no meu perfil). */
  pinned?: boolean;
}

export type NotificationKind =
  'like' | 'comment' | 'repost' | 'follow' | 'message' | 'flyer' | 'coletivo';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  text: string;
  timeLabel: string;
  read: boolean;
  actorUid?: string; // quem fez a ação (foto no modal)
  postId?: string; // destino ao tocar
  conversationId?: string;
  venueId?: string;
  coletivoId?: string;
}

export interface StatsData {
  visits7: number;
  visits30: number;
  dailyVisits: number[];
  newFollowers: number;
  likes: number;
  comments: number;
  postViews: number;
  mapViews?: number;
  directionsClicks?: number;
  flyerViews?: number;
}
