"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PenSquare, LogOut, MessageSquare } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { Timestamp } from "firebase/firestore";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { NewChatDialog } from "@/components/new-chat-dialog";
import { subscribeToConversations, Conversation } from "@/lib/firestore";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";

export function Sidebar() {
  const { user, signOut } = useAuth();
  const pathname = usePathname();
  const [conversations, setConversations] = useState<Conversation[]>([]);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeToConversations(user.uid, setConversations);
    return () => unsub();
  }, [user]);

  const getOtherMember = (convo: Conversation) => {
    if (!user) return null;
    const otherId = convo.members.find((m) => m !== user.uid);
    return otherId ? convo.memberInfo[otherId] : null;
  };

  return (
    <aside className="flex flex-col w-72 border-r bg-card h-full shrink-0">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-orange-400 to-orange-600">
            <MessageSquare className="h-4 w-4 text-white" />
          </div>
          <span className="font-semibold text-sm">TaskHero Chat</span>
        </div>
        <NewChatDialog>
          <Button size="icon" variant="ghost" className="h-8 w-8 hover:bg-orange-50 hover:text-orange-600">
            <PenSquare className="h-4 w-4" />
          </Button>
        </NewChatDialog>
      </div>

      {/* Conversation list */}
      <ScrollArea className="flex-1">
        <div className="p-2 space-y-0.5">
          {conversations.length === 0 && (
            <div className="text-center py-12 px-4">
              <MessageSquare className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No conversations yet</p>
              <p className="text-xs text-muted-foreground/70 mt-1">
                Click <span className="font-medium">✎</span> to start one
              </p>
            </div>
          )}
          {conversations.map((convo) => {
            const other = getOtherMember(convo);
            if (!other) return null;
            const isActive = pathname === `/chat/${convo.id}`;
            const initials = other.displayName
              ?.split(" ")
              .map((n) => n[0])
              .join("")
              .toUpperCase()
              .slice(0, 2);

            return (
              <Link href={`/chat/${convo.id}`} key={convo.id}>
                <div
                  className={cn(
                    "flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors cursor-pointer",
                    isActive
                      ? "bg-orange-50 text-orange-900"
                      : "hover:bg-muted/60"
                  )}
                >
                  <div className="relative shrink-0">
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={other.photoURL} alt={other.displayName} />
                      <AvatarFallback>{initials}</AvatarFallback>
                    </Avatar>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-sm font-medium truncate">{other.displayName}</p>
                      {convo.lastMessageAt && (
                        <span className="text-[10px] text-muted-foreground shrink-0">
                          {formatDistanceToNow((convo.lastMessageAt as Timestamp).toDate(), {
                            addSuffix: false,
                          })}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {convo.lastMessage || "Start chatting…"}
                    </p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </ScrollArea>

      {/* User footer */}
      {user && (
        <div className="border-t p-3 flex items-center gap-3">
          <Avatar className="h-8 w-8 shrink-0">
            <AvatarImage src={user.photoURL ?? ""} alt={user.displayName ?? ""} />
            <AvatarFallback className="text-xs">
              {user.displayName?.[0]?.toUpperCase() ?? "?"}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium truncate">{user.displayName}</p>
            <p className="text-[10px] text-muted-foreground truncate">{user.email}</p>
          </div>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 hover:bg-red-50 hover:text-red-500 shrink-0"
            onClick={signOut}
            title="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </aside>
  );
}
