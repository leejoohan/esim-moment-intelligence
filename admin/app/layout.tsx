import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
export const metadata: Metadata = { title: 'Roamly | Commerce Admin', description: 'eSIM operations and marketplace fulfilment' };
export default function RootLayout({children}: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
