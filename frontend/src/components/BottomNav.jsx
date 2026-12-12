import { NavLink } from 'react-router-dom';
import { haptic } from '../telegram/telegram.js';

const items = [
  { to: '/', label: 'Home', icon: '◈', end: true },
  { to: '/tools', label: 'Tools', icon: '⚙' },
  { to: '/hosting', label: 'Bots', icon: '🤖' },
  { to: '/console', label: 'API', icon: '⇄' },
  { to: '/account', label: 'Me', icon: '☺' },
];

export default function BottomNav() {
  return (
    <nav className="bottom-nav">
      {items.map((it) => (
        <NavLink
          key={it.to}
          to={it.to}
          end={it.end}
          onClick={() => haptic('light')}
          className={({ isActive }) => (isActive ? 'active' : '')}
        >
          <span className="nav-icon">{it.icon}</span>
          <span>{it.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
