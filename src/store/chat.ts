"use client";

import { create } from "zustand";
import type { Message, Reaction } from "@/lib/types";

export type ChatState = {
  conversationId: string | null;
  messages: Message[];
  reactions: Record<string, Reaction[]>;
  loading: boolean;
  hasMore: boolean;
  replyTo: Message | null;
  editingId: string | null;
  typing: Record<string, number>;
  /** live text others are typing right now */
  live: Record<string, { text: string; exp: number }>;
  /** someone asked me for a high five */
  five: { from: string; at: number } | null;
  /** other members' last_read_at for the open conversation */
  reads: Record<string, string>;
  /** message id to scroll to + flash */
  jumpTo: string | null;
  /** multi-select mode (1.50.0): selected message ids in this conversation */
  selectedIds: string[];
  selectMode: boolean;
};

export const useChat = create<ChatState>(() => ({
  conversationId: null,
  messages: [],
  reactions: {},
  loading: false,
  hasMore: true,
  replyTo: null,
  editingId: null,
  typing: {},
  live: {},
  five: null,
  reads: {},
  jumpTo: null,
  selectedIds: [],
  selectMode: false,
}));
