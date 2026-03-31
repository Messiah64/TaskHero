'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation'; // <-- MUST be next/navigation
import { useAuth } from '@/components/AuthProvider';
import { db } from '@/lib/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export default function OnboardingPage() {
    // --- 1. ALL HOOKS AT THE VERY TOP ---
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [loading, setLoading] = useState(false);
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [formData, setFormData] = useState({ firstName: '', lastName: '', college: '', dob: '' });

    // --- 2. EARLY RETURNS GO HERE (AFTER ALL HOOKS) ---
    if (authLoading) return <div className="min-h-screen flex items-center justify-center">Loading...</div>;
    if (!user) return <div className="min-h-screen flex items-center justify-center">Please log in first.</div>;

    // --- 3. SUBMIT FUNCTION ---
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            // Save the user's details to the Firestore database
            await setDoc(doc(db, 'users', user.uid), {
                ...formData,
                onboardingComplete: true,
                email: user.email,
            }, { merge: true });

            // Send them to the dashboard!
            router.push('/dashboard');
        } catch (error) {
            console.error('Error saving profile:', error);
        } finally {
            setLoading(false);
        }
    };

    // --- 4. THE UI ---
    return (
        <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-4">
            <div className="max-w-md w-full bg-white p-8 rounded-xl shadow-sm border border-gray-100">
                <h1 className="text-2xl font-bold text-center text-gray-900 mb-6">Complete Your Profile</h1>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="firstName">First Name</Label>
                        <Input id="firstName" value={formData.firstName} onChange={(e) => setFormData({ ...formData, firstName: e.target.value })} required />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="lastName">Last Name</Label>
                        <Input id="lastName" value={formData.lastName} onChange={(e) => setFormData({ ...formData, lastName: e.target.value })} required />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="college">College/University</Label>
                        <Input id="college" value={formData.college} onChange={(e) => setFormData({ ...formData, college: e.target.value })} required />
                    </div>

                    <Button type="submit" className="w-full mt-6 bg-orange-500 hover:bg-orange-600" disabled={loading}>
                        {loading ? 'Saving...' : 'Finish Setup'}
                    </Button>
                </form>
            </div>
        </div>
    );
}