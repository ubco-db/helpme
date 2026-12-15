import { withSentryConfig } from '@sentry/nextjs/config'

import injectWhyDidYouRender from './scripts/why-did-you-render/index.mjs'

// Next.js sets this before loading the config. It is unset for
// `next dev/build --webpack`, which we only use for why-did-you-render debugging.
const isTurbopack = Boolean(process.env.TURBOPACK)

const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN
if (!sentryAuthToken && process.env.NODE_ENV === 'production') {
  console.warn(
    '[sentry] SENTRY_AUTH_TOKEN is not set. Production source maps will not be uploaded and the library will keep them in the build output; Sentry traces will stay minified.',
  )
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false, // disabled since it messes with antd forms unfortunately
  allowedDevOrigins: ['helpme.test'],
  // The React Compiler auto-memoizes components and hooks, so manual useMemo/useCallback
  // are rarely needed. It used to be a misconception that React 19 enabled this on its own;
  // it has to be opted into explicitly. We use the Rust implementation that ships with
  // Next.js/Turbopack because it compiles faster and uses ~30% less memory than Babel.
  //
  // It is gated on Turbopack on purpose: `next dev --webpack` is only used for
  // why-did-you-render debugging (see the webpack comment below). The Rust compiler
  // is Turbopack-only, and auto-memoization would defeat the point of inspecting
  // unoptimized re-renders anyway. (Webpack also currently fails to statically
  // generate pages with an RSC consumer manifest error, but that happens with or
  // without the compiler, so it is unrelated.)
  reactCompiler: isTurbopack,
  experimental: {
    // The Rust compiler is only available on Turbopack.
    turbopackRustReactCompiler: isTurbopack,
    // Reclaims stale/unused Turbopack memory + disk cache during long dev sessions.
    turbopackGc: true,
    // Only compiles client-side dynamic imports when the browser actually requests them.
    turbopackLazyDynamicImports: true,
    // Runs PostCSS/loaders in worker threads instead of child processes to reduce
    // memory and CPU usage. Requires Node >= 20.9 (we run v20/v22).
    turbopackPluginRuntimeStrategy: 'workerThreads',
    webpackMemoryOptimizations: true,
    webpackBuildWorker: true,
    serverActions: {
      allowedOrigins: ['localhost:3000', 'helpme.test:3100'],
    },
  },
  images: {
    loader: 'custom',
    loaderFile: './loader.js',
    // remotePatterns is a list of where all of our images can come from. It is needed otherwise malicious users can use our server to optimize their own images
    remotePatterns: [
      {
        // allow images from the same host
        protocol: process.env.NEXT_PUBLIC_HOST_PROTOCOL,
        hostname: process.env.NEXT_PUBLIC_HOSTNAME,
        port:
          process.env.NEXT_PUBLIC_HOSTNAME === 'localhost'
            ? process.env.NEXT_PUBLIC_DEV_PORT
            : '',
      },
      {
        // allow images from google
        protocol: 'https',
        port: '',
        hostname: '*.googleusercontent.com',
        pathname: '**',
      },
    ],
  },
  // NOTE: why-did-you-render uses a custom Webpack config, which is IGNORED when using Turbopack (the default in Next.js 16).
  // To enable why-did-you-render for deep React debugging:
  //   1. Change your dev script in package.json from "next dev" to "next dev --webpack"
  //   2. Set NEXT_PUBLIC_WHY_DID_YOU_RENDER=true in your .env
  //   3. Run `yarn dev` as usual — it will use Webpack instead of Turbopack
  //   Remember to revert the dev script when done debugging.
  webpack: (config, context) => {
    if (process.env.NEXT_PUBLIC_WHY_DID_YOU_RENDER === 'true') {
      injectWhyDidYouRender(config, context)
    }
    return config
  },
}

export default withSentryConfig(nextConfig, {
  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  org: 'university-of-british-colum-p0',
  project: 'helpme',
  sentryUrl: 'https://sentry.io/',
  // Source maps are only uploaded when this is set in the build environment.
  // Without it Sentry falls back to the minified bundles.
  authToken: sentryAuthToken,

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: true,

  // Automatically annotate React components to show their full name in breadcrumbs and session replay
  reactComponentAnnotation: {
    enabled: true,
  },

  // Route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
  // Deprecated in v11 and removed in v12; the proxy already excludes this path.
  tunnelRoute: '/sentry-tunnel',

  // v11 replacement for `hideSourceMaps`: upload maps, inject debug IDs, then
  // delete the client maps so they are not served publicly.
  sourcemaps: {
    // When there is no token, keep the maps so a later manual upload can still
    // symbolicate the release instead of deleting the only copy.
    upload: Boolean(sentryAuthToken),
    injectDebugIds: true,
    delete: Boolean(sentryAuthToken),
  },

  // v11 replacement for `disableLogger`.
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
  },
})
