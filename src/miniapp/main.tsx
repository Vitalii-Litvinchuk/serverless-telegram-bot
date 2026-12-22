import { render } from '@solidjs/web';
import { App } from './App.tsx';
import './styles/tokens.css';
import './styles/app.css';

export function mount(): void {
  const root = document.getElementById('root');
  if (root == null) return;
  render(() => <App />, root);
}

mount();
