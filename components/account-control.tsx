"use client";
import { signIn, signOut, useSession } from "next-auth/react";
import { LogIn, LogOut } from "lucide-react";
export default function AccountControl() {
 const { data: session, status } = useSession();
 if (status === "loading") return <span className="text-xs text-zinc-500">Checking account…</span>;
 if (session?.user) return <button onClick={() => signOut({ callbackUrl: "/login" })} className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white"><LogOut size={15}/> Sign out</button>;
 return <button onClick={() => signIn("google", { callbackUrl: "/" })} className="inline-flex items-center gap-2 text-sm text-zinc-300 hover:text-accent"><LogIn size={15}/> Sign in</button>;
}
