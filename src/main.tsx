import { render } from 'preact';

const root = document.getElementById('app');
if (root) render(<footer>Version {__APP_VERSION__}</footer>, root);
