import { useApp } from '../app/store';
import { BellIcon } from './icons';
import { HeaderSearch } from './SearchPanel';

export function Header() {
  const { setNotificationsOpen, unreadNotifications, setTab } = useApp();

  return (
    <header className="app-header">
      <button
        type="button"
        className="header-logo"
        onClick={() => setTab('home')}
        aria-label="ZonaDub — início"
      >
        <img src="/assets/logo-zonadub.webp" alt="ZonaDub" decoding="async" />
      </button>
      <HeaderSearch />
      <div className="header-actions">
        <button
          type="button"
          className="header-btn"
          onClick={() => setNotificationsOpen(true)}
          aria-label="Notificações"
        >
          <BellIcon size={20} />
          {unreadNotifications > 0 && <span className="badge">{unreadNotifications}</span>}
        </button>
      </div>
    </header>
  );
}
