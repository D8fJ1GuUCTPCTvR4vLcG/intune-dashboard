import { render } from 'preact';
import './styles/main.css';
import { App } from './ui/App';
import { applyTheme } from './ui/Shell';

applyTheme();

const root = document.getElementById('app');
if (root) render(<App />, root);
