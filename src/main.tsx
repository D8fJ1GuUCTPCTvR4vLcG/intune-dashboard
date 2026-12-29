import { render } from 'preact';
import { LanguageProvider } from './i18n/context';
import './styles/main.css';
import { App } from './ui/App';
import { applyTheme } from './ui/Shell';

applyTheme();

const root = document.getElementById('app');
if (root) {
  render(
    <LanguageProvider>
      <App />
    </LanguageProvider>,
    root,
  );
}
