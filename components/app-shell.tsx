'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Compass, House, MountainSnow, Users, Smartphone } from 'lucide-react';

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
export function AppShell() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [offline, setOffline] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const display = window.matchMedia('(display-mode: standalone)');
    const sync = () => setInstalled(display.matches || !!(navigator as Navigator & { standalone?: boolean }).standalone);
    const connection = () => setOffline(!navigator.onLine);
    const available = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPrompt); };
    const complete = () => { setInstalled(true); setPrompt(null); };
    sync(); connection();
    window.addEventListener('beforeinstallprompt', available);
    window.addEventListener('appinstalled', complete);
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    display.addEventListener('change', sync);
    if ('serviceWorker' in navigator && window.isSecureContext && !['localhost', '127.0.0.1'].includes(location.hostname)) {
      navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {});
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', available);
      window.removeEventListener('appinstalled', complete);
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
      display.removeEventListener('change', sync);
    };
  }, []);
  async function install() {
    if (!prompt) return;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      setMessage(choice.outcome === 'accepted' ? 'Installation requested. Follow your browser’s instructions.' : 'You can keep using VergeCommon in your browser.');
    } catch { setMessage('Use your browser’s menu to install VergeCommon.'); }
    setPrompt(null);
  }
  return <>
    {offline && <output className="connection-note">You’re offline. Reconnect before saving changes; unsent changes are not queued.</output>}
    {prompt && !installed && <aside className="install-note"><span>Keep your community close.</span><button onClick={install}>Install VergeCommon</button><button aria-label="Dismiss install suggestion" onClick={() => setPrompt(null)}>Later</button></aside>}
    {message && <output className="connection-note">{message}<button onClick={() => setMessage('')} aria-label="Dismiss installation message">×</button></output>}
    <nav className="mobile-app-nav" aria-label="App navigation">
      {/* UC1: the same words as the header (lib/site-nav.mjs MAIN_NAV) */}
      <Link href="/home/"><House size={21} aria-hidden="true"/>Home</Link>
      <Link href="/landscape/"><MountainSnow size={21} aria-hidden="true"/>Landscape</Link>
      <Link href="/network/"><Compass size={21} aria-hidden="true"/>Find a co-op</Link>
      <Link href="/workspace/"><Users size={21} aria-hidden="true"/>My co-ops</Link>
      <Link href="/app/"><Smartphone size={21} aria-hidden="true"/>{installed ? 'App help' : 'Get the app'}</Link>
    </nav>
  </>;
}
