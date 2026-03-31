'use client';

import { useState } from 'react';
import { auth } from '@/lib/firebase';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { Zap, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function LoginPage() {
    const [loading, setLoading] = useState(false);

    const handleGoogleSignIn = async () => {
        setLoading(true);
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        try {
            await signInWithPopup(auth, provider);
        } catch (err) {
            console.error(err);
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#FAFAFA] flex flex-col items-center justify-center p-6">
            <div className="w-full max-w-sm bg-white border shadow-sm rounded-3xl p-8 flex flex-col items-center text-center">
                <div className="bg-orange-500 p-2.5 rounded-xl text-white mb-6"><Zap size={28} /></div>
                <h1 className="text-2xl font-extrabold mb-2 text-zinc-900">Welcome to TaskHero</h1>
                <p className="text-zinc-500 text-sm mb-8">Sign in with your campus email.</p>
                <Button onClick={handleGoogleSignIn} disabled={loading} variant="outline" className="w-full h-12 rounded-full text-base">
                    {loading ? <Loader2 className="animate-spin text-zinc-400" /> : "Continue with Google"}
                </Button>
            </div>
        </div>
    );
}