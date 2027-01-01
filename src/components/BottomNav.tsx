import { useApp } from '../app/store';
import type { Tab } from '../types';
import { Avatar } from './Avatar';
// CSS da área Home/criar/menu/pesquisa (BottomNav está sempre montado).
import '../styles/area-home.css';
import { DiscIcon, HomeIcon, MapPinIcon, UserIcon, UsersIcon } from './icons';

const ITEMS: { tab: Tab; label: string; Icon: typeof HomeIcon }[] = [
  { tab: 'home', label: 'Home', Icon: HomeIcon },
  { tab: 'map', label: 'Mapa', Icon: MapPinIcon },
  { tab: 'coletivos', label: 'Coletivos', Icon: UsersIcon },
  { tab: 'mixer', label: 'Mixer', Icon: DiscIcon },
  { tab: 'profile', label: 'Perfil', Icon: UserIcon },
];

export function BottomNav() {
  const { tab, setTab, me, conversations } = useApp();
  const unreadMessages = conversations.reduce((sum, c) => sum + c.unread, 0);
  return (
    <nav className="bottom-nav" aria-label="Navegação principal">
      {ITEMS.map(({ tab: itemTab, label, Icon }) => (
        <button
          key={itemTab}
          type="button"
          className={`bottom-nav-item${tab === itemTab ? ' is-active' : ''}`}
          onClick={() => setTab(itemTab)}
          aria-label={label}
          aria-current={tab === itemTab ? 'page' : undefined}
        >
          {itemTab === 'profile' && me ? (
            <Avatar name={me.name} hue={me.bannerHue} photoUrl={me.photoUrl} size={26} />
          ) : (
            <Icon size={24} />
          )}
          {itemTab === 'coletivos' && unreadMessages > 0 && (
            <span className="badge badge--nav">{unreadMessages}</span>
          )}
        </button>
      ))}
    </nav>
  );
}
