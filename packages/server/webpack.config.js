// Webpack config for building for production
const path = require('path');
const nodeExternals = require('webpack-node-externals');
const SentryWebpackPlugin = require('@sentry/webpack-plugin');
const TsconfigPathsPlugin = require('tsconfig-paths-webpack-plugin');

module.exports = function (options) {
  const plugins = options.plugins || [];

  // Only add Sentry plugin if auth token is available
  if (process.env.SENTRY_AUTH_TOKEN) {
    plugins.push(
      SentryWebpackPlugin.sentryWebpackPlugin({
        authToken: process.env.SENTRY_AUTH_TOKEN,
        org: 'university-of-british-colum-p0',
        project: 'helpme-nestjs',
      }),
    );
  }

  return {
    ...options,
    cache: {
      type: 'filesystem',
      buildDependencies: {
        config: [__filename],
      },
    },
    resolve: {
      ...(options.resolve || {}),
      plugins: [
        ...((options.resolve && options.resolve.plugins) || []),
        // Nest CLI 12 no longer adds this for custom webpack configs, but the
        // server relies on `baseUrl: ./src` for non-relative imports.
        new TsconfigPathsPlugin({
          configFile: path.resolve(__dirname, 'tsconfig.json'),
        }),
      ],
    },
    externals: [
      nodeExternals({
        allowlist: ['@koh/common'],
        additionalModuleDirs: [path.resolve(__dirname, '../../node_modules')], // handle yarn workspaces https://github.com/liady/webpack-node-externals/issues/39
      }),
    ],
    module: {
      rules: [
        {
          test: /.tsx?$/,
          use: 'ts-loader',
          exclude: /node_modules/,
        },
        {
          test: /.tsx?$/,
          use: 'ts-loader',
          include: /@koh/, // Build packages we depend on
        },
        {
          test: /\.md$/,
          type: 'asset/source', // allows us to import .md files into our typescript rather than requiring to read them at runtime
        },
      ],
    },
    devtool: 'source-map',
    plugins: plugins,
    optimization: {
      emitOnErrors: false,
    },
  };
};
