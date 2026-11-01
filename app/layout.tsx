import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title:'Temiz İz', description:'Birlikte daha temiz sokaklar.', icons:{icon:'/favicon.svg'} };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="tr"><body>{children}</body></html>; }
