'use client';

import { auth } from '@/lib/firebase';
import { signOut } from 'firebase/auth';
import { Button } from '@/components/ui/button';

export default function Dashboard() {
    return (
        <div className="min-h-screen bg-[#FAFAFA] flex flex-col items-center justify-center p-10">
            <h1 className="text-3xl font-bold mb-4">Welcome to TaskHero Dashboard!</h1>
            <p className="text-zinc-500 mb-8">You have successfully completed onboarding.</p>
            <Button onClick={() => signOut(auth)} variant="destructive">Log Out (For Testing)</Button>
        </div>
    );
}