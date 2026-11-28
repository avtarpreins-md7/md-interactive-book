import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const reg of registrations) {
      reg.unregister().catch(() => {});
    }
  });
} else {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, r) {
      r?.update().catch(() => {});
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
