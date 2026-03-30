"use client";

export const dynamic = "force-dynamic";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { MessageSquare } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { Sidebar } from "@/components/sidebar";
import { NewChatDialog } from "@/components/new-chat-dialog";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

export default function ChatPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [user, loading, router]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex h-full">
      <Sidebar />

      {/* Empty state — shown on desktop when no convo selected */}
      <div className="flex-1 hidden md:flex flex-col items-center justify-center bg-muted/20">
        <div className="text-center max-w-xs">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-100 to-orange-200 mx-auto mb-4">
            <MessageSquare className="h-8 w-8 text-orange-500" />
          </div>
          <h2 className="text-lg font-semibold mb-1">Your messages</h2>
          <p className="text-sm text-muted-foreground mb-4">
            Select a conversation or start a new one.
          </p>
          <NewChatDialog>
            <Button size="sm" className="gap-2">
              <MessageSquare className="h-4 w-4" />
              New Message
            </Button>
          </NewChatDialog>
        </div>
      </div>
    </div>
  );
}
