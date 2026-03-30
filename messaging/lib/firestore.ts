import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  addDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  updateDoc,
  limit,
} from "firebase/firestore";
import { db } from "./firebase";

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  lastSeen?: Timestamp;
  online?: boolean;
}

export interface Message {
  id: string;
  text: string;
  senderId: string;
  senderName: string;
  senderPhoto: string;
  createdAt: Timestamp;
}

export interface Conversation {
  id: string;
  members: string[];
  memberInfo: Record<string, { displayName: string; photoURL: string; email: string }>;
  lastMessage: string;
  lastMessageAt: Timestamp | null;
  createdAt: Timestamp;
}

// Upsert user profile on sign-in
export async function upsertUser(user: UserProfile) {
  const ref = doc(db, "users", user.uid);
  await setDoc(
    ref,
    {
      uid: user.uid,
      displayName: user.displayName,
      email: user.email,
      photoURL: user.photoURL,
      lastSeen: serverTimestamp(),
      online: true,
    },
    { merge: true }
  );
}

// Mark user offline
export async function setUserOffline(uid: string) {
  const ref = doc(db, "users", uid);
  await updateDoc(ref, { online: false, lastSeen: serverTimestamp() });
}

// Search users by display name or email (simple prefix search)
export async function searchUsers(queryStr: string, currentUid: string): Promise<UserProfile[]> {
  const ref = collection(db, "users");
  const snap = await getDocs(ref);
  const lower = queryStr.toLowerCase();
  return snap.docs
    .map((d) => d.data() as UserProfile)
    .filter(
      (u) =>
        u.uid !== currentUid &&
        (u.displayName?.toLowerCase().includes(lower) ||
          u.email?.toLowerCase().includes(lower))
    );
}

// Get or create a 1:1 conversation between two users
export async function getOrCreateConversation(
  uid1: string,
  user1: { displayName: string; photoURL: string; email: string },
  uid2: string,
  user2: { displayName: string; photoURL: string; email: string }
): Promise<string> {
  const convoId = [uid1, uid2].sort().join("_");
  const ref = doc(db, "conversations", convoId);
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    await setDoc(ref, {
      members: [uid1, uid2],
      memberInfo: {
        [uid1]: user1,
        [uid2]: user2,
      },
      lastMessage: "",
      lastMessageAt: null,
      createdAt: serverTimestamp(),
    });
  }

  return convoId;
}

// Send a message
export async function sendMessage(
  conversationId: string,
  message: { text: string; senderId: string; senderName: string; senderPhoto: string }
) {
  const messagesRef = collection(db, "conversations", conversationId, "messages");
  await addDoc(messagesRef, {
    ...message,
    createdAt: serverTimestamp(),
  });

  const convoRef = doc(db, "conversations", conversationId);
  await updateDoc(convoRef, {
    lastMessage: message.text,
    lastMessageAt: serverTimestamp(),
  });
}

// Subscribe to conversations for a user
export function subscribeToConversations(
  uid: string,
  callback: (conversations: Conversation[]) => void
) {
  const ref = collection(db, "conversations");
  const q = query(ref, where("members", "array-contains", uid), orderBy("lastMessageAt", "desc"));

  return onSnapshot(q, (snap) => {
    const convos = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    })) as Conversation[];
    callback(convos);
  });
}

// Subscribe to messages in a conversation
export function subscribeToMessages(
  conversationId: string,
  callback: (messages: Message[]) => void
) {
  const ref = collection(db, "conversations", conversationId, "messages");
  const q = query(ref, orderBy("createdAt", "asc"), limit(100));

  return onSnapshot(q, (snap) => {
    const messages = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    })) as Message[];
    callback(messages);
  });
}
