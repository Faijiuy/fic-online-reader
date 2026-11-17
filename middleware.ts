import { NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  const expectedPassword = process.env.READER_PASSWORD;
  const expectedUsername = process.env.READER_USERNAME || "reader";

  // Fail closed: never serve reader pages if the password has not been configured.
  if (!expectedPassword) {
    return new NextResponse("Reader access is not configured yet. Set READER_PASSWORD in Vercel.", {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }

  const authorization = request.headers.get("authorization");
  if (authorization?.startsWith("Basic ")) {
    try {
      const decoded = atob(authorization.slice(6));
      const separator = decoded.indexOf(":");
      const username = decoded.slice(0, separator);
      const password = decoded.slice(separator + 1);

      if (separator >= 0 && username === expectedUsername && password === expectedPassword) {
        return NextResponse.next();
      }
    } catch {
      // Malformed credentials fall through to the authentication challenge.
    }
  }

  return new NextResponse("Authentication required.", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="Fiction Library", charset="UTF-8"',
      "Cache-Control": "no-store"
    }
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)"]
};
