import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import type { User } from './proxyType';
import { isProd, OrganizationRole, UserRole } from './proxyType';
import * as Sentry from '@sentry/nextjs';
import { getAuthTokenString } from '@/app/api/cookie-utils';

// These are files that do not require authentication. Used for displaying logos outside of HelpMe.
const publicFiles: RegExp[] = [
  new RegExp('^/helpme_logo_(full|medium|small)[.]png$'),
  new RegExp('^/ubc_logo[.]png$'),
  new RegExp('^/actually_public/.*$'),
];

// These are the public pages that do not require authentication. Adding an * will match any characters after the page (e.g. if the page has search query params).
const publicPages: string[] = [
  '/login',
  '/register*',
  '/failed*',
  '/password*',
  '/about',
  '/',
  '/invite*',
  '/qi/*', // queue invite page
  '/error_pages*',
  '/lti/login',
  '/lti/register*',
  '/lti/failed*',
  '/lti/password*',
  '/lti/deep-link*',
  '/lti/embeddable/*',
];

/* This represents the proxy on the FRONTEND NEXT.JS server.

  This will run when trying to access ANY PAGE (or public files). It does NOT run for requests to our
  Nest.js backend (which has its own middleware stuff).

  This should not to be confused with our devProxy.
  Our devProxy is a Reverse Proxy that makes it so requests to localhost:3001 goes to our frontend
  (which goes through this proxy.ts file) and localhost:3001/api goes to localhost:3002 (our nest.js backend).
  For prod we use httpd.conf in a separate service for our proxy, but it does the same thing.

  Basically, what this does is that for each page request, it does a fetch from the backend to get the user's
  profile data to see if they're allowed to see the page they're trying to visit. If they don't have permission,
  they get redirected elsewhere.
  Some may argue against this approach due to performance/UX reasons and to instead place this check on each page itself,
  this works well enough for us because Next.js prefetches all page links and we also cache the backend's profile response
  with redis so it's fast.

  Used to be called middleware.ts in Next.js versions 15 and below.
*/
export async function proxy(
  request: NextRequest,
): Promise<NextResponse<unknown>> {
  const { url, nextUrl, cookies } = request;

  const isPublicPageRequested = isPublicPage(nextUrl.pathname);

  const isPublicFileRequested = isPublicFile(nextUrl.pathname);

  const searchParams =
    url.indexOf('?') > 0
      ? url
          .substring(url.indexOf('?') + 1)
          .split('&')
          .map((v) => v.split('='))
          .map(([k, v]) => ({ [decodeURIComponent(k)]: decodeURIComponent(v) }))
          .reduce((p, c) => ({ ...p, ...c }), {})
      : {};
  const isLaunchFromLti = searchParams['launch_from_lti'];

  if (isLaunchFromLti) {
    const response = NextResponse.redirect(new URL(`/login`, url));
    response.cookies.delete('lti_auth_token');
    return response;
  }

  // // Case: If not on production, allow access to /dev pages (to skip other middleware checks)
  if (nextUrl.pathname.startsWith('/dev') && !isProd()) {
    return NextResponse.next();
  }

  const hasToken = cookies.has('lti_auth_token') || cookies.has('auth_token');
  const isInLti = cookies.has('lti_auth_token') && !cookies.has('auth_token');
  const cookieName = isInLti ? 'lti_auth_token' : 'auth_token';
  const defaultPage = isInLti ? '/lti' : '/courses';

  // Case: User tries to access a page that requires authentication without an auth token
  if (!hasToken && !isPublicPageRequested && !isPublicFileRequested) {
    return NextResponse.redirect(
      new URL(
        `${isInLti ? '/lti' : ''}/login?redirect=${nextUrl.pathname}`,
        url,
      ),
    );
  }

  let response: Response | undefined;
  let userData: User | undefined;

  try {
    response =
      isPublicPageRequested || isPublicFileRequested
        ? undefined
        : await fetchUser(cookies, cookieName);

    userData =
      response &&
      ((response.status >= 200 && response.status < 300) ||
        response.status == 302)
        ? ((await response.json()) as User)
        : undefined;
  } catch (error) {
    return await handleRetry(request, async () => {
      console.error('Error fetching user data in proxy.ts:', await error);
      Sentry.captureEvent({
        message: `Unknown error in proxy.ts`,
        level: 'error',
        extra: {
          requestedRoute: nextUrl.pathname,
          error,
        },
      });
      return NextResponse.redirect(
        new URL(
          `${isInLti ? '/lti' : ''}/login?error=fetchError&redirect=${nextUrl.pathname}`,
          url,
        ),
      );
    });
  }

  // Case: User has auth token and tries to access a page that requires authentication
  if (response && !isPublicPageRequested && !isPublicFileRequested) {
    // If the auth token is invalid, redirect to /login
    if (response.status === 401) {
      // I have no clue if the session is actually expired or what exactly.
      return await handleRetry(
        request, // pass in the request (gets sent to proxy() again)
        () => {
          // run this function once out of retry attempts
          const response = NextResponse.redirect(
            new URL(
              `${isInLti ? '/lti' : ''}/login?error=sessionExpired&redirect=${nextUrl.pathname}`,
              url,
            ),
          );
          response.cookies.delete('auth_token');
          response.cookies.delete('lti_auth_token');
          return response;
        },
        1, // retry only once
      );
    } else if (response.status >= 300 && response.status < 400) {
      // The user was redirected (from some other part of our app, maybe even this proxy)
      // We should just let them through to the next page
      return NextResponse.next();
    } else if (response.status === 429) {
      // Too many requests (somehow. This should never happen since the getUser api has no throttler, but i'm leaving this here in case that changes).
      // Ideally, we would just do an antd message.error, but we can't do that in middelware since it's server-side.
      // The best solution we have right now is just sending them to the /429 page, which has a back button.
      // This should now never happen since the handleRetry will try again after 0.25s, 1s, and then 2s.
      return await handleRetry(request, () => {
        return NextResponse.redirect(new URL('/error_pages/429', url));
      });
    } else if (response.status >= 400) {
      // this really is not meant to happen
      const contentType = response.headers?.get('Content-Type');
      if (contentType?.includes('application/json')) {
        const userData: User = (await response.json()) as User;
        Sentry.captureEvent({
          message: `Unknown error in proxy.ts ${response.status}: ${response.statusText}`,
          level: 'error',
          extra: {
            requestedRoute: nextUrl.pathname,
            statusText: response.statusText,
            statusCode: response.status,
            userId: userData.id,
            userEmail: userData.email,
            userRole: userData.organization?.organizationRole,
          },
        });
      } else if (contentType?.includes('text/html')) {
        const text = (await response.text()) as string;
        Sentry.captureEvent({
          message: `Unknown error in proxy.ts ${response.status}: ${response.statusText}`,
          level: 'error',
          extra: {
            requestedRoute: nextUrl.pathname,
            statusText: response.statusText,
            statusCode: response.status,
            text,
          },
        });
      } else {
        Sentry.captureEvent({
          message: `Unknown error in proxy.ts ${response.status}: ${response.statusText}`,
          level: 'error',
          extra: {
            requestedRoute: nextUrl.pathname,
            statusText: response.statusText,
            statusCode: response.status,
          },
        });
      }
      return await handleRetry(request, () => {
        const redirectResponse = NextResponse.redirect(
          new URL(
            `${isInLti ? '/lti' : ''}/login?error=errorCode${response.status}${encodeURIComponent(response.statusText)}&redirect=${nextUrl.pathname}`,
            url,
          ),
        );
        redirectResponse.cookies.delete('auth_token');
        redirectResponse.cookies.delete('lti_auth_token');
        return redirectResponse;
      });
    }
  }

  // Case: User has auth token, but auth token defines restrict paths
  // Solution: Redirect to /login if there's no match
  // Skipped if the requested page is not a public page
  if (
    userData &&
    userData.restrictPaths != undefined &&
    !isPublicPageRequested &&
    !isPublicFileRequested
  ) {
    const pathOrPaths = userData.restrictPaths;
    const requestPath = nextUrl.pathname;
    let isAllowedOnPath: boolean;
    if (Array.isArray(pathOrPaths)) {
      isAllowedOnPath = false;
      for (const path of pathOrPaths) {
        if (path.startsWith('r')) {
          const regex = new RegExp(path.substring(1), 'i');
          if (regex.test(requestPath)) {
            isAllowedOnPath = true;
            break;
          }
        } else {
          if (requestPath == path) {
            isAllowedOnPath = true;
            break;
          }
        }
      }
    } else {
      if (pathOrPaths.startsWith('r')) {
        const regex = new RegExp(pathOrPaths.substring(1), 'i');
        isAllowedOnPath = regex.test(requestPath);
      } else {
        isAllowedOnPath = requestPath == (pathOrPaths as string);
      }
    }

    if (!isAllowedOnPath) {
      return NextResponse.redirect(
        new URL(
          `/api/v1/logout?redirect=${nextUrl.pathname}${isInLti ? '&lti=true' : ''}`,
          url,
        ),
      );
    }
  }

  if (userData && !isPublicPageRequested && !isPublicFileRequested) {
    // Case: User has auth token and tries to access a page that requires email verification.
    //  Check:
    //  - if page is /verify and email is not verified, allow access
    //  - if page is /verify and email is verified, redirect to /courses
    //  - if email is not verified, redirect to /verify
    if (
      nextUrl.pathname.startsWith(`${isInLti ? '/lti' : ''}/verify`) &&
      !isEmailVerified(userData)
    ) {
      return NextResponse.next();
    } else if (
      nextUrl.pathname.startsWith(`${isInLti ? '/lti' : ''}/verify`) &&
      isEmailVerified(userData)
    ) {
      return NextResponse.redirect(new URL(defaultPage, url));
    } else if (!isEmailVerified(userData)) {
      return NextResponse.redirect(
        new URL(`${isInLti ? '/lti' : ''}/verify`, url),
      );
    }

    // Redirect to /courses if user is not an admin and tries to access pages that should be accessed by organization admin (or professor)
    if (
      nextUrl.pathname.startsWith('/organization') &&
      userData.organization &&
      userData.organization.organizationRole !== OrganizationRole.ADMIN &&
      userData.organization.organizationRole !== OrganizationRole.PROFESSOR
    ) {
      return NextResponse.redirect(new URL(defaultPage, url));
    }

    // Redirect to /courses if user is not an admin and tries to access pages that should be accessed by an application admin
    if (
      nextUrl.pathname.startsWith('/admin') &&
      userData.userRole !== UserRole.ADMIN
    ) {
      return NextResponse.redirect(new URL(defaultPage, url));
    }
  }

  // Case: User has auth token and tries to access a public page that isn't /invite or /lti or /qi or /error_pages etc.
  if (
    isPublicPageRequested &&
    hasToken &&
    !nextUrl.pathname.startsWith('/invite') &&
    !nextUrl.pathname.startsWith('/lti') &&
    !nextUrl.pathname.startsWith('/qi/') &&
    !nextUrl.pathname.startsWith('/error_pages') &&
    !nextUrl.pathname.startsWith('/about') &&
    nextUrl.pathname !== '/' // let logged-in users access landing page
  ) {
    return NextResponse.redirect(new URL(defaultPage, url));
  }

  return NextResponse.next();
}

const isPublicPage = (url: string) => {
  return publicPages.some((page) => {
    const regex = new RegExp(`^${page.replace('*', '.*')}$`);
    return regex.test(url);
  });
};

const isPublicFile = (url: string) => {
  return publicFiles.some((file) => file.test(url));
};

const isEmailVerified = (userData: User): boolean => {
  return userData.emailVerified;
};

async function fetchUser(
  cookies: NextRequest['cookies'],
  cookieName = 'auth_token',
): Promise<Response | undefined> {
  if (!cookies.has(cookieName)) {
    return undefined;
  }

  const authToken = await getAuthTokenString();
  const response: Response = await fetch(
    `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/v1/profile`,
    {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authToken,
        Cookie: authToken,
      },
      credentials: 'include',
    },
  ).then((res) => res);

  const contentType = response?.headers?.get('Content-Type');
  if (contentType?.includes('application/json')) {
    return response; // Type assertion needed due to conditional return type
  } else if (contentType?.includes('text/html')) {
    const text = response.text();
    Sentry.captureEvent({
      message: `Unknown error in getUser ${response.status}: ${response.statusText}`,
      level: 'error',
      extra: {
        text,
        response,
      },
    });
    return Promise.reject(text);
  } else {
    return Promise.reject(
      'Unknown error in getUser' + JSON.stringify(response),
    );
  }
}

/**
 * Handles retry logic for failed requests.
 * On 1st retry wait 0.25s, on 2nd retry add a 1s delay, on 3rd retry add a 2s delay
 *  */
async function handleRetry(
  request: NextRequest,
  failureCallback: () => NextResponse | Promise<NextResponse>,
  maxRetries = 3,
) {
  const { cookies } = request;
  const retryCookie = cookies.get('retry_attempts')?.value ?? '0';
  const currentRetries = Number(retryCookie);

  // 1st retry → 250ms, 2nd → 1000ms, 3rd → 2000ms
  const WAIT_TIMES = [250, 1000, 2000];

  if (currentRetries < maxRetries) {
    const waitTime = WAIT_TIMES[currentRetries] ?? 2000;
    await sleep(waitTime);

    // I realize that setting cookies like this essentially turns it into a counter variable, but I tried adding a counter variable to proxy() instead and it didn't work
    cookies.set('retry_attempts', (currentRetries + 1).toString());
    return await proxy(request); // try again
  } else {
    // Exceeded retry attempts
    return await failureCallback();
  }
}

/**
 * Small helper to pause execution in proxy.
 */
function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const config = {
  // `unstable_allowDynamic` was the legacy Edge-runtime escape hatch for dynamic
  // code evaluation (https://nextjs.org/docs/messages/edge-dynamic-code-evaluation).
  // It was needed because we had imports from @koh/common, which used reflect-metadata, which
  // I guess was not supported by the node.js runtime.
  // Instead, we use a file named proxyTypes.ts, which has a copy of some of the types/enums
  // from @koh/common.
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - scripts
     * - styles
     * - sentry-tunnel (Sentry monitoring)
     */
    '/((?!api|_next/static|_next/image|favicon.ico|robots.txt|scripts|styles|sentry-tunnel).*)',
  ],
};
