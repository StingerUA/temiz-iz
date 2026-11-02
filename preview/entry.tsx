import { createRoot } from 'react-dom/client';
import EcoApp from '../app/eco-app';
import '../app/globals.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
createRoot(root).render(<EcoApp />);
