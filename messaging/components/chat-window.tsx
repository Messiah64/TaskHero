"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MessageBubble } from "@/components/message-bubble";
import { MessageInput } from "@/components/message-input";
import { subscribeToMessages, sendMessage, Message, Conversation } from "@/lib/firestore";
import { useAuth } from "@/lib/auth-context";

interface ChatWindowProps {
  conversation: Conversation;
}

export function ChatWindow({ conversation }: ChatWindowProps) {
  const { user } = useAuth();
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  const otherMemberId = conversation.members.find((m) => m !== user?.uid);
  const otherMember = otherMemberId ? conversation.memberInfo[otherMemberId] : null;

  const otherInitials = otherMember?.displayName
    ?.split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  useEffect(() => {
    const unsub = subscribeToMessages(conversation.id, setMessages);
    return () => unsub();
  }, [conversation.id]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async (text: string) => {
    if (!user) return;
    await sendMessage(conversation.id, {
      text,
      senderId: user.uid,
      senderName: user.displayName ?? "Unknown",
      senderPhoto: user.photoURL ?? "",
    });
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b bg-card shrink-0">
        <Button
          size="icon"
          variant="ghost"
          className="h-8 w-8 md:hidden"
          onClick={() => router.push("/chat")}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        {otherMember && (
          <>
            <Avatar className="h-9 w-9">
              <AvatarImage src={otherMember.photoURL} alt={otherMember.displayName} />
              <AvatarFallback>{otherInitials}</AvatarFallback>
            </Avatar>
            <div>
              <p className="text-sm font-semibold">{otherMember.displayName}</p>
              <p className="text-xs text-muted-foreground">{otherMember.email}</p>
            </div>
          </>
        )}
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 px-4">
        <div className="py-4 space-y-1">
          {messages.length === 0 && (
            <div className="text-center py-16">
              <p className="text-sm text-muted-foreground">
                Say hello to {otherMember?.displayName ?? "them"}!
              </p>
            </div>
          )}
          {messages.map((msg, i) => {
            const prevMsg = messages[i - 1];
            const showAvatar = !prevMsg || prevMsg.senderId !== msg.senderId;
            return (
              <MessageBubble
                key={msg.id}
                message={msg}
                isOwn={msg.senderId === user?.uid}
                showAvatar={showAvatar}
              />
            );
          })}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      {/* Input */}
      <div className="shrink-0">
        <MessageInput onSend={handleSend} />
      </div>
    </div>
  );
}
