import { redirect } from 'next/navigation';

/** A buyer has one conversation with ZARQA, so the chat icon opens it directly. */
export default function ChatPage() {
  redirect('/chat/toko');
}
