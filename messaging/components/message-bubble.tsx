"use client";

import { format } from "date-fns";
import { Timestamp } from "firebase/firestore";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { Message } from "@/lib/firestore";

interface MessageBubbleProps {
  message: Message;
  isOwn: boolean;
  showAvatar: boolean;
}

export function MessageBubble({ message, isOwn, showAvatar }: MessageBubbleProps) {
  const time = message.createdAt
    ? format((message.createdAt as Timestamp).toDate(), "h:mm a")
    : "";

  const initials = message.senderName
    ? message.senderName.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)
    : "?";

  return (
    <div className={cn("flex items-end gap-2 animate-fade-in", isOwn && "flex-row-reverse")}>
      {/* Avatar spacer / actual avatar */}
      <div className="w-7 shrink-0">
        {showAvatar && !isOwn && (
          <Avatar className="h-7 w-7">
            <AvatarImage src={message.senderPhoto} alt={message.senderName} />
            <AvatarFallback className="text-xs">{initials}</AvatarFallback>
          </Avatar>
        )}
      </div>

      <div className={cn("flex flex-col gap-0.5 max-w-[70%]", isOwn && "items-end")}>
        {showAvatar && !isOwn && (
          <span className="text-xs text-muted-foreground px-1">{message.senderName}</span>
        )}
        <div
          className={cn(
            "rounded-2xl px-3.5 py-2 text-sm leading-relaxed break-words",
            isOwn
              ? "bg-primary text-primary-foreground rounded-br-sm"
              : "bg-muted text-foreground rounded-bl-sm"
          )}
        >
          {message.text}
        </div>
        <span className="text-[11px] text-muted-foreground px-1">{time}</span>
      </div>
    </div>
  );
}
