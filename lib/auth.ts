import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";

export const authOptions: NextAuthOptions = {
  providers: [GoogleProvider({ clientId: process.env.GOOGLE_CLIENT_ID ?? "", clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "" })],
  secret: process.env.NEXTAUTH_SECRET,
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
  callbacks: {
    async signIn({ profile }) {
      const allowedEmail = process.env.ALLOWED_EMAIL?.trim().toLowerCase();
      const accountEmail = profile?.email?.trim().toLowerCase();
      return Boolean(allowedEmail && accountEmail && accountEmail === allowedEmail && profile?.email_verified);
    },
    async jwt({ token, profile }) { if (profile?.email) token.email = profile.email.toLowerCase(); return token; },
    async session({ session, token }) { if (session.user && token.email) session.user.email = String(token.email); return session; }
  },
  pages: { signIn: "/login" }
};
