'use client';

import dynamic from 'next/dynamic';

const AuthProvider = dynamic(
    () => import('@/components/AuthProvider').then(mod => ({ default: mod.AuthProvider })),
    { ssr: false }
);

export function ClientProviders({ children }: { children: React.ReactNode }) {
    return <AuthProvider>{children}</AuthProvider>;
}
