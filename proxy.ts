import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_2FA_COOKIE_NAME,
  extractSessionIdFromAccessToken,
  getAdmin2faClearCookieOptions,
  verifyAdmin2faCookie,
} from "@/lib/admin-2fa";
import { createAdminClient } from "@/lib/supabase/admin";

function isExemptFrom2faRedirect(pathname: string): boolean {
  return (
    pathname === "/admin/verify" ||
    pathname.startsWith("/admin/verify/") ||
    pathname === "/admin/login" ||
    pathname === "/api/admin/2fa/send" ||
    pathname === "/api/admin/2fa/verify"
  );
}

/**
 * Next.js 16 Proxy: enforces server-side admin 2FA gate on /account/*, /admin/*,
 * /api/account/*, /api/admin/*, and /api/receipts/* BEFORE any page renders
 * or streams SSR props. Server Component loaders & API routes repeat the check
 * using the exact same shared helpers for defense in depth.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isExemptFrom2faRedirect(pathname)) {
    return NextResponse.next();
  }

  const isApiRoute = pathname.startsWith("/api/");
  const isAdminRoute =
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname.startsWith("/api/admin/");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    if (isApiRoute) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  const adminSupabase = createAdminClient();
  const { data: adminRow } = await adminSupabase
    .from("admins")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!adminRow) {
    if (isAdminRoute) {
      if (isApiRoute) {
        return NextResponse.json(
          { error: "Admin access required." },
          { status: 403 }
        );
      }
      return NextResponse.redirect(new URL("/account", request.url));
    }
    return response;
  }

  // Authenticated admin: verify session-bound ph_admin_2fa cookie
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const sessionId = extractSessionIdFromAccessToken(session?.access_token);
  const twoFaCookie = request.cookies.get(ADMIN_2FA_COOKIE_NAME)?.value;

  if (!sessionId || !verifyAdmin2faCookie(twoFaCookie, user.id, sessionId)) {
    if (isApiRoute) {
      const denied = NextResponse.json(
        {
          error:
            "Admin 2FA verification required. Please verify your session at /admin/verify.",
          code: "ADMIN_2FA_REQUIRED",
        },
        { status: 403 }
      );
      if (twoFaCookie) {
        denied.cookies.set(
          ADMIN_2FA_COOKIE_NAME,
          "",
          getAdmin2faClearCookieOptions()
        );
      }
      return denied;
    }

    const verifyRedirect = NextResponse.redirect(
      new URL("/admin/verify", request.url)
    );
    if (twoFaCookie) {
      verifyRedirect.cookies.set(
        ADMIN_2FA_COOKIE_NAME,
        "",
        getAdmin2faClearCookieOptions()
      );
    }
    return verifyRedirect;
  }

  return response;
}

export const config = {
  matcher: [
    "/account",
    "/account/:path*",
    "/admin",
    "/admin/:path*",
    "/api/account/:path*",
    "/api/admin/:path*",
    "/api/receipts/:path*",
  ],
};
