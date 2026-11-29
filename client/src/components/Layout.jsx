import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import { titleCase } from '../format';
import Icon from './Icon';

export default function Layout() {
  const { user, isLibrarian, canManage, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);

  const links = [
    ['/', 'Dashboard', 'dashboard'],
    ['/books', canManage ? 'Books' : 'Catalogue', 'book'],
    ...(canManage
      ? [['/members', 'Members', 'members'], ['/signup-requests', 'Sign-up Requests', 'user'], ['/circulation', 'Issue & Return', 'swap']]
      : [['/my-library', 'My Library', 'user']]),
    ...(isLibrarian ? [['/staff', 'Staff', 'members']] : []),
    ['/explorer', 'Database Explorer', 'schema'],
    ['/playground', 'SQL Playground', 'terminal'],
  ];

  return (
    <div className="shell">
      <header className="topbar">
        <button className="icon-btn" onClick={() => setOpen(true)} aria-label="Open navigation" aria-expanded={open}><Icon name="menu" size={22} /></button>
        <span className="brand-name">PageFlow</span>
      </header>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`sidebar${open ? ' open' : ''}`}>
        <div className="brand">
          <span className="brand-mark">P</span>
          <div><span className="brand-name">PageFlow</span><small>Library Management</small></div>
          <button className="icon-btn close-nav" onClick={() => setOpen(false)} aria-label="Close navigation"><Icon name="close" /></button>
        </div>
        <nav aria-label="Main">
          {links.map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === '/'}><Icon name={icon} /><span>{label}</span></NavLink>
          ))}
        </nav>
        <div className="who">
          <div>
            <strong>{user.full_name || user.username}</strong>
            <small>{titleCase(user.role)}</small>
          </div>
          <button className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out"><Icon name="logout" /></button>
        </div>
      </aside>
      <main className="content"><div className="page" key={pathname}><Outlet /></div></main>
    </div>
  );
}
