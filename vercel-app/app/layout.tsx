import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title:'Project — Make good things', description:'A connected creative workspace by Convex, LLC.' };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
