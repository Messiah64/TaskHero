'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { auth, db } from '@/lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { Loader2, Zap } from 'lucide-react';

interface AuthContextType {
    user: User | null;
    loading: boolean;
}

const AuthContext = createContext<AuthContextType>({ user: null, loading: true });

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);
    const router = useRouter();
    const pathname = usePathname();

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
            if (firebaseUser) {
                setUser(firebaseUser);
                try {
                    const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
                    const isComplete = userDoc.exists() && userDoc.data().onboardingComplete === true;

                    if (!isComplete && pathname !== '/onboarding') {
                        router.push('/onboarding');
                    } else if (isComplete && (pathname === '/login' || pathname === '/onboarding' || pathname === '/')) {
                        router.push('/dashboard');
                    }
                } catch (error) {
                    console.error("Auth check error:", error);
                }
            } else {
                setUser(null);
                if (pathname !== '/login' && pathname !== '/') {
                    router.push('/login');
                }
            }
            setLoading(false);
        });

        return () => unsubscribe();
    }, [pathname, router]);

    // --- MOVE THE LOADING RETURN HERE (AFTER ALL HOOKS) ---
    if (loading) {
        return (
            <div className="min-h-screen bg-[#FAFAFA] flex flex-col items-center justify-center">
                <div className="bg-orange-500 p-2 rounded-xl text-white mb-4 animate-pulse">
                    <Zap size={28} fill="currentColor" />
                </div>
                <Loader2 className="animate-spin text-zinc-400" size={24} />
            </div>
        );
    }

    return (
        <AuthContext.Provider value={{ user, loading }}>
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => useContext(AuthContext);