import { isProd } from '@koh/common';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe, ConsoleLogger } from '@nestjs/common';
// Pass these to ValidationPipe explicitly. Nest's lazy `import()` of them
// fails under Jest's ESM loader (ERR_VM_MODULE_NOT_MODULE) and static imports
// also keep the bundler from treating them as optional.
import * as classValidator from 'class-validator';
import * as classTransformer from 'class-transformer';
import { NestFactory } from '@nestjs/core';
// These CommonJS modules are called as functions, so use `import = require` to
// keep them callable at runtime (a namespace import is not callable).
import cookieParser = require('cookie-parser');
import morgan = require('morgan');
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';
import { StripUndefinedPipe } from './stripUndefined.pipe';
// `express-session` is a CommonJS module that exports a callable function via
// `export =`. A namespace import (`import * as`) is not callable under
// TypeScript 6, so use the `import = require` form to get a callable value.
import expressSession = require('express-session');
import { ApplicationConfigService } from './config/application_config.service';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Chromiumly } from 'chromiumly';
import helmet from 'helmet';
import LtiMiddleware from './lti/lti.middleware';
import { formatWithOptions } from 'util'; // default depth for stringifying is 2. I set it to 3

class CustomLogger extends ConsoleLogger {
  // remove the timestamp on each message since pm2 already has a timestamp
  // NOTE: that doing `timestamp: false` only removes the +ms offset between each message, which we want to keep
  protected getTimestamp(): string {
    return '';
  }
}

export async function bootstrap(hot: any): Promise<void> {
  const logger = new CustomLogger('System');
  console.log = (...args) =>
    logger.log(formatWithOptions({ depth: 3 }, ...args));
  console.error = (...args) =>
    logger.error(formatWithOptions({ depth: 3 }, ...args));
  console.warn = (...args) =>
    logger.warn(formatWithOptions({ depth: 3 }, ...args));

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new CustomLogger('', {
      logLevels: ['error', 'warn', 'log', 'debug', 'verbose'],
    }),
  });

  app.enableShutdownHooks(); // So we can clean up SSE.
  app.setGlobalPrefix('api/v1');

  const configService = app.get(ApplicationConfigService);
  await configService.loadConfig();

  if (isProd()) {
    console.log(`Running production at ${process.env.DOMAIN}.`);
  } else {
    console.log(
      `Running non-production at ${process.env.DOMAIN}. THIS MSG SHOULD NOT APPEAR ON PROD VM`,
    );
  }

  addGlobalsToApp(app);
  app.setGlobalPrefix('api/v1');

  app.use(morgan('dev'));
  // Use express's built-in body parsers instead of the phantom body-parser dep.
  app.use(json({ limit: '50mb' }));
  app.use(urlencoded({ limit: '50mb', extended: true }));

  app.use(
    expressSession({
      secret: process.env.SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      cookie: {
        secure: isProd(), // Ensure cookies are sent over HTTPS in production
      },
    }),
  );

  app.enableCors({
    origin: '*',
    allowedHeaders: 'Content-Type, Accept',
  });

  // Setup LTIJS as a middleware to listen at /api/v1/lti
  await LtiMiddleware.enable(app, '/api/v1/lti');

  // Chromiumly is used with the gotenberg docker service for pdf conversion
  Chromiumly.configure({ endpoint: 'http://localhost:3004' });

  app.set('trust proxy', 'loopback'); // Trust requests from the loopback address
  await app.listen(3002);

  if (hot) {
    hot.accept();
    hot.dispose(() => app.close());
  }
}

// Global settings that should be true in prod and in integration tests
export function addGlobalsToApp(app: INestApplication, test = false): void {
  if (!test) {
    // If not an LTI route, use standard helmet, cookieParser
    // Regex: (?!\/lti) means NOT /lti, avoids using these middlewares at (/api/v1)/lti routes
    app.use(/\/api\/v1(?!\/lti)/, cookieParser());
    app.use(
      /\/api\/v1(?!\/lti)/,
      helmet({
        contentSecurityPolicy: {
          directives: {
            upgradeInsecureRequests: isProd() ? [] : null,
          },
        },
      }),
    );
    // If an LTI route, use customized helmet, cookieParser
    app.use(
      /\/api\/v1\/lti/,
      helmet({
        frameguard: false,
        contentSecurityPolicy: false,
      }),
    );
    app.use(/\/api\/v1\/lti/, cookieParser(process.env.LTI_SECRET_KEY));
  } else {
    app.use(/(?!\/lti)/, cookieParser());
    app.use(/(?!\/lti)/, helmet());
    // If an LTI route, use customized helmet, cookieParser
    app.use(
      /\/lti/,
      helmet({
        frameguard: false,
        contentSecurityPolicy: false,
      }),
    );
    app.use(/\/lti/, cookieParser(process.env.LTI_SECRET_KEY));
  }

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      validatorPackage: classValidator,
      transformerPackage: classTransformer,
    }),
  );
  app.useGlobalPipes(new StripUndefinedPipe());
}
