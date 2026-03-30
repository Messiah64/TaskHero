"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { searchUsers, getOrCreateConversation, UserProfile } from "@/lib/firestore";
import { useAuth } from "@/lib/auth-context";

interface NewChatDialogProps {
  children: React.ReactNode;
}

export function NewChatDialog({ children }: NewChatDialogProps) {
  const { user } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [starting, setStarting] = useState<string | null>(null);

  const handleSearch = async (q: string) => {
    setQuery(q);
    if (!q.trim() || !user) {
      setResults([]);
      return;
    }
    setSearching(true);
    const users = await searchUsers(q, user.uid);
    setResults(users);
    setSearching(false);
  };

  const startChat = async (target: UserProfile) => {
    if (!user) return;
    setStarting(target.uid);
    const convoId = await getOrCreateConversation(
      user.uid,
      {
        displayName: user.displayName ?? "Unknown",
        photoURL: user.photoURL ?? "",
        email: user.email ?? "",
      },
      target.uid,
      {
        displayName: target.displayName,
        photoURL: target.photoURL,
        email: target.email,
      }
    );
    setOpen(false);
    setQuery("");
    setResults([]);
    setStarting(null);
    router.push(`/chat/${convoId}`);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New Message</DialogTitle>
        </DialogHeader>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by name or email…"
            value={query}
            onChange={(e) => handleSearch(e.target.value)}
            className="pl-9"
            autoFocus
          />
        </div>

        <div className="mt-1 space-y-1 max-h-64 overflow-y-auto">
          {searching && (
            <div className="flex justify-center py-4">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          )}
          {!searching && query && results.length === 0 && (
            <p className="text-sm text-center text-muted-foreground py-4">No users found</p>
          )}
          {results.map((u) => (
            <button
              key={u.uid}
              onClick={() => startChat(u)}
              disabled={starting === u.uid}
              className="w-full flex items-center gap-3 p-2.5 rounded-lg hover:bg-accent transition-colors text-left"
            >
              <Avatar className="h-9 w-9">
                <AvatarImage src={u.photoURL} alt={u.displayName} />
                <AvatarFallback>
                  {u.displayName?.[0]?.toUpperCase() ?? "?"}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{u.displayName}</p>
                <p className="text-xs text-muted-foreground truncate">{u.email}</p>
              </div>
              {starting === u.uid && (
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              )}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
