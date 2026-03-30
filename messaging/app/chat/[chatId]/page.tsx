"use client";

export const dynamic = "force-dynamic";

import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Conversation } from "@/lib/firestore";
import { useAuth } from "@/lib/auth-context";
import { Sidebar } from "@/components/sidebar";
import { ChatWindow } from "@/components/chat-window";
import { Loader2 } from "lucide-react";

export default function ChatDetailPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const params = useParams();
  const chatId = params.chatId as string;

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [loadingConvo, setLoadingConvo] = useState(true);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
      return;
    }
    if (!user || !chatId) return;

    const fetchConvo = async () => {
      const ref = doc(db, "conversations", chatId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        setConversation({ id: snap.id, ...snap.data() } as Conversation);
      } else {
        router.replace("/chat");
      }
      setLoadingConvo(false);
    };

    fetchConvo();
  }, [user, loading, chatId, router]);

  if (loading || loadingConvo) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex h-full">
      {/* Sidebar — hidden on mobile when chat is open */}
      <div className="hidden md:flex">
        <Sidebar />
      </div>

      {/* Chat area */}
      <div className="flex-1 min-w-0">
        {conversation ? (
          <ChatWindow conversation={conversation} />
        ) : (
          <div className="h-full flex items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        )}
      </div>
    </div>
  );
}
