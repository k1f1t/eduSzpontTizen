import './styles/tv.css';
import { EduSzpontTvApp } from './ui/App';

declare global {
  interface Window {
    __eduSzpontApp?: EduSzpontTvApp;
  }
}

const root = document.getElementById('app');
if (root && !window.__eduSzpontApp) {
  window.__eduSzpontApp = new EduSzpontTvApp(root);
}
