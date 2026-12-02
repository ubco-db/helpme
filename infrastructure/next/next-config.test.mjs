// Guards the Next.js toolchain and the parts of next.config.mjs that must stay
// in sync when the framework is upgraded. Upgrades have historically drifted
// (e.g. bumping `next` but not `@next/eslint-plugin-next`, or believing React 19
// enabled the React Compiler automatically). These tests are cheap and general.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '../..')
const require = createRequire(import.meta.url)

const readJson = (relativePath) => require(path.join(root, relativePath))

/**
 * Pulls the numeric parts out of a semver spec such as `^16.4.6` or `19.3.1`.
 * We only care about major/minor (and patch for exact pins) here.
 */
function parseVersion(spec, label) {
  const match = String(spec).match(/(\d+)\.(\d+)\.(\d+)/)
  assert.ok(match, `Could not parse a version out of ${label}: "${spec}"`)
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    key: `${match[1]}.${match[2]}.${match[3]}`,
  }
}

test('Next.js and @next/eslint-plugin-next stay on the same release line', () => {
  const rootPackage = readJson('package.json')
  const frontendPackage = readJson('packages/frontend/package.json')

  const next = parseVersion(
    frontendPackage.dependencies.next,
    'packages/frontend/package.json dependencies.next',
  )
  const eslintPlugin = parseVersion(
    rootPackage.devDependencies['@next/eslint-plugin-next'],
    'package.json devDependencies["@next/eslint-plugin-next"]',
  )

  assert.deepEqual(
    { major: eslintPlugin.major, minor: eslintPlugin.minor },
    { major: next.major, minor: next.minor },
    `@next/eslint-plugin-next (${eslintPlugin.key}) must match the installed ` +
      `Next.js minor version (${next.key}); bump both together`,
  )
  assert.ok(
    next.major > 16 || (next.major === 16 && next.minor >= 4),
    `Next.js should stay on 16.4+ (the first release that ships React 19.3), ` +
      `but package.json pins ${next.key}`,
  )
})

test('React, React DOM, and their type definitions stay in sync', () => {
  const frontendPackage = readJson('packages/frontend/package.json')
  const { dependencies, devDependencies } = frontendPackage

  const react = parseVersion(dependencies.react, 'dependencies.react')
  const reactDom = parseVersion(
    dependencies['react-dom'],
    'dependencies["react-dom"]',
  )
  assert.equal(
    reactDom.key,
    react.key,
    `react-dom (${reactDom.key}) must be the exact same version as react (${react.key})`,
  )
  assert.ok(
    react.major > 19 || (react.major === 19 && react.minor >= 3),
    `Next.js 16.4 ships React 19.3, but package.json pins react ${react.key}`,
  )

  const typesReact = parseVersion(
    devDependencies['@types/react'],
    'devDependencies["@types/react"]',
  )
  const typesReactDom = parseVersion(
    devDependencies['@types/react-dom'],
    'devDependencies["@types/react-dom"]',
  )
  assert.equal(
    typesReact.major,
    react.major,
    `@types/react (${typesReact.key}) major must match react (${react.key})`,
  )
  assert.equal(
    typesReactDom.major,
    react.major,
    `@types/react-dom (${typesReactDom.key}) major must match react (${react.key})`,
  )

  // The @types packages are additionally pinned via resolutions/overrides.
  // If those drift from devDependencies, editors and CI end up with different
  // JSX types than the runtime packages.
  for (const field of ['resolutions', 'overrides']) {
    const pinned = frontendPackage[field]
    if (!pinned) continue
    for (const name of ['@types/react', '@types/react-dom']) {
      if (pinned[name] === undefined) continue
      const declared = parseVersion(
        devDependencies[name],
        `devDependencies["${name}"]`,
      )
      const pinnedVersion = parseVersion(pinned[name], `${field}["${name}"]`)
      assert.equal(
        pinnedVersion.key,
        declared.key,
        `${field}["${name}"] (${pinnedVersion.key}) must match devDependencies["${name}"] (${declared.key})`,
      )
    }
  }
})

test('installed Next.js/React packages match the declared versions', () => {
  const frontendPackage = readJson('packages/frontend/package.json')
  const resolveFromFrontend = (request) =>
    require.resolve(request, { paths: [path.join(root, 'packages/frontend')] })
  const installedVersion = (packageJsonPath) =>
    require(resolveFromFrontend(packageJsonPath)).version

  const declaredNext = parseVersion(
    frontendPackage.dependencies.next,
    'dependencies.next',
  )
  const installedNext = parseVersion(
    installedVersion('next/package.json'),
    'installed next',
  )
  assert.deepEqual(
    { major: installedNext.major, minor: installedNext.minor },
    { major: declaredNext.major, minor: declaredNext.minor },
    `node_modules is stale: next ${installedNext.key} is installed but package.json wants ${declaredNext.key}. Run yarn install.`,
  )

  const declaredReact = parseVersion(
    frontendPackage.dependencies.react,
    'dependencies.react',
  )
  const installedReact = parseVersion(
    installedVersion('react/package.json'),
    'installed react',
  )
  assert.equal(
    installedReact.key,
    declaredReact.key,
    `node_modules is stale: react ${installedReact.key} is installed but package.json wants ${declaredReact.key}. Run yarn install.`,
  )

  const declaredTypesReact = parseVersion(
    frontendPackage.devDependencies['@types/react'],
    'devDependencies["@types/react"]',
  )
  const installedTypesReact = parseVersion(
    installedVersion('@types/react/package.json'),
    'installed @types/react',
  )
  assert.equal(
    installedTypesReact.key,
    declaredTypesReact.key,
    `node_modules is stale: @types/react ${installedTypesReact.key} is installed but package.json wants ${declaredTypesReact.key}. Run yarn install.`,
  )
})

test('next.config enables the React Compiler on Turbopack but not on webpack', async () => {
  const configBaseUrl = pathToFileURL(
    path.join(root, 'packages/frontend/next.config.mjs'),
  )
  const originalTurbopack = process.env.TURBOPACK

  async function importConfig(bundler) {
    if (bundler === 'turbopack') {
      process.env.TURBOPACK = '1'
    } else {
      delete process.env.TURBOPACK
    }
    // Next.js caches ES modules by URL; the query string forces a re-evaluation
    // so each bundler sees the right value of process.env.TURBOPACK.
    const url = new URL(configBaseUrl)
    url.searchParams.set('test-bundler', bundler)
    return (await import(url.href)).default
  }

  try {
    const turbopackConfig = await importConfig('turbopack')
    const webpackConfig = await importConfig('webpack')

    assert.equal(
      turbopackConfig.reactCompiler,
      true,
      'the React Compiler should run under Turbopack (the default bundler)',
    )
    assert.equal(
      turbopackConfig.experimental.turbopackRustReactCompiler,
      true,
      'the faster Rust React Compiler should be used under Turbopack',
    )
    assert.equal(
      webpackConfig.reactCompiler,
      false,
      'the React Compiler must be off for `--webpack` so why-did-you-render sees unoptimized renders',
    )
    assert.equal(
      webpackConfig.experimental.turbopackRustReactCompiler,
      false,
      'turbopackRustReactCompiler is Turbopack-only and would throw under `--webpack`',
    )

    for (const [bundler, config] of [
      ['turbopack', turbopackConfig],
      ['webpack', webpackConfig],
    ]) {
      assert.equal(
        config.experimental.turbopackGc,
        true,
        `turbopackGc should stay enabled (${bundler} config)`,
      )
      assert.equal(
        config.experimental.turbopackLazyDynamicImports,
        true,
        `turbopackLazyDynamicImports should stay enabled (${bundler} config)`,
      )
    }
  } finally {
    if (originalTurbopack === undefined) {
      delete process.env.TURBOPACK
    } else {
      process.env.TURBOPACK = originalTurbopack
    }
  }
})
