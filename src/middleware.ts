import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'

export async function middleware(request: NextRequest) {
  const response = NextResponse.next()

  // Skip static assets and public pages
  const { pathname } = request.nextUrl

  // OAuth grįžimas į Site URL (portalo pradžią) su ?code= – kai Supabase nepripažįsta redirect adreso,
  // jis meta į Site URL. Persiunčiam į žaidimo callback, kad prisijungimas baigtųsi žaidime.
  if (pathname === '/' && request.nextUrl.searchParams.has('code')) {
    const url = request.nextUrl.clone()
    url.pathname = '/digital/auth/callback'
    return NextResponse.redirect(url)
  }
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname === '/suspended' ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname.startsWith('/cards') ||
    pathname.startsWith('/events') ||
    pathname.startsWith('/community-decks') ||
    pathname.startsWith('/leaderboards') ||
    pathname.startsWith('/users') ||
    pathname.startsWith('/arena')
  ) {
    return response
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet: { name: string; value: string; options?: Record<string, unknown> }[]) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value)
            response.cookies.set(name, value, options as Parameters<typeof response.cookies.set>[2])
          })
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return response

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()

  if (profile?.role === 'banned') {
    return NextResponse.redirect(new URL('/suspended', request.url))
  }

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
