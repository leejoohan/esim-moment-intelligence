import './globals.css';
import type {Metadata} from 'next';
import type {ReactNode} from 'react';
export const metadata:Metadata={title:'TripSignal — Travel eSIMs',description:'Choose a travel eSIM and stay connected on arrival.'};
export default function Layout({children}:{children:ReactNode}){return <html lang="en"><body>{children}</body></html>}
