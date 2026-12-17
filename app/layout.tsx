import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title:'YULA', description:'Birlikte daha temiz sokaklar.', icons:{icon:'/yula-symbol.webp'} };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="tr"><body>{children}</body></html>; }
