import type { INestApplication } from '@nestjs/common';
import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, getMetadataArgsStorage } from 'typeorm';
import type {
  NextFunction,
  Request as ExpressRequest,
  Response as ExpressResponse,
} from 'express';
import { isProd } from '@koh/common';
import type {
  DynamicRegistrationSecondaryOptions,
  IdToken,
  LtiMessageRegistration,
  LtiPlatformRegistration,
  Provider,
} from '@bhunt02/lti-typescript';
import {
  ContextTokenModel,
  Database,
  Debug,
  PlatformModel,
  register,
} from '@bhunt02/lti-typescript';
import { JwtService } from '@nestjs/jwt';
import { LtiService } from './lti.service';

const dynRegScopes = [
  'https://purl.imsglobal.org/spec/lti-reg/scope/registration',
  'https://purl.imsglobal.org/spec/lti-reg/scope/registration.readonly',
];

type CanvasLtiMessageRegistration = LtiMessageRegistration & {
  preferred_presentation?: string;
  iframe?: { width: number; height: number };
  'https://canvas.instructure.com/lti/launch_height'?: string;
  'https://canvas.instructure.com/lti/launch_width'?: string;
  'https://canvas.instructure.com/lti/display_type'?: string;
  'https://canvas.instructure.com/lti/visibility'?: string;
};

type CanvasDynamicRegistrationSecondaryOptions =
  DynamicRegistrationSecondaryOptions & {
    scope: string;
    'https://canvas.instructure.com/lti/privacy_level': string;
    'https://purl.imsglobal.org/spec/lti-tool-configuration': Partial<LtiPlatformRegistration>;
  };

export default class LtiMiddleware {
  private prefix: string;
  private reservedRoutes: {
    loginUrl?: string;
    keySetUrl?: string;
    dynRegUrl?: string;
  };
  private readonly redirectRoutes: string[] = [];

  private readonly configService: ConfigService;
  private readonly jwtService: JwtService;
  private readonly ltiService: LtiService;
  private readonly dataSource: DataSource;

  static async enable(app: INestApplication, baseUrl: string): Promise<void> {
    try {
      const ltiMiddleware = new LtiMiddleware(app, baseUrl);
      const provider = await ltiMiddleware.setup();
      // The library's session validator dereferences `req.body.state` while
      // clearing the OAuth state cookie. Express only populates `req.body` when
      // a body parser runs, so bodyless requests (e.g. the admin panel's
      // GET /api/v1/lti/platform) leave it undefined and crash the whole
      // process. Default it to an empty object before the provider sees it.
      app.use(baseUrl, (req: ExpressRequest, _res, next) => {
        if (!req.body) {
          req.body = {};
        }
        next();
      });
      app.use(baseUrl, provider.app);

      const ltiService = app.get<LtiService>(LtiService);
      ltiService.provider = provider;
    } catch (err) {
      // Don't allow LTI failure to prevent application from working, but log its error
      console.error(`FAILED TO INITIALIZE LTI AS A MIDDLEWARE`);
      console.error(err);
    }
  }

  private baseRoute(): string {
    return `${this.configService.get<string>('DOMAIN')}${this.prefix}`;
  }
  private constructor(
    private app: INestApplication,
    baseUrl: string,
  ) {
    this.configService = this.app.get<ConfigService>(ConfigService);
    this.jwtService = this.app.get<JwtService>(JwtService);
    this.ltiService = this.app.get<LtiService>(LtiService);
    this.dataSource = this.app.get<DataSource>(DataSource);

    this.prefix = (baseUrl.startsWith('/') ? '' : '/') + baseUrl;
    this.reservedRoutes = {
      loginUrl: `/login`,
      keySetUrl: `/keys`,
      dynRegUrl: `/register`,
    };

    this.redirectRoutes = [
      this.baseRoute(),
      `${this.configService.get<string>('DOMAIN')}/lti`,
    ];
  }

  private async setup(): Promise<Provider> {
    const variables: Record<string, any> = {
      secret: this.configService.get<string>('LTI_SECRET_KEY'),
      user: this.configService.get<string>(
        `POSTGRES${isProd() ? '_NONROOT' : ''}_USER`,
      ),
      password: this.configService.get<string>(
        `POSTGRES${isProd() ? '_NONROOT' : ''}_PASSWORD`,
      ),
      host: this.configService.get<string>('POSTGRES_HOST'),
      port: this.configService.get<string>('POSTGRES_PORT'),
      db: this.configService.get<string>('POSTGRES_LTI_DB'),
    };
    Object.entries(variables).forEach(([k, v]) => {
      if (!v) {
        throw new Error(`Missing ${k} environment variable.`);
      }
    });

    const messages = [
      {
        type: 'LtiResourceLinkRequest',
        placements: [
          // CANVAS
          'link_selection',
          'course_home_sub_navigation',
          'course_navigation',
          'module_menu',
        ],
        // CANVAS PROPERTIES
        'https://canvas.instructure.com/lti/launch_height': '100%',
        'https://canvas.instructure.com/lti/launch_width': '100%',
        // possible values: "default" | "full_width" | "full_width_in_context" | "full_width_with_nav" | "in_nav_context" | "borderless" | "new_window"
        'https://canvas.instructure.com/lti/display_type':
          'full_width_in_context',
      },
      {
        type: 'LtiDeepLinkingRequest',
        target_link_uri: this.baseRoute(),
        label: 'HelpMe',
        placements: ['editor_button'],
        roles: [
          'http://purl.imsglobal.org/vocab/lis/v2/membership#Instructor',
          'http://purl.imsglobal.org/vocab/lis/v2/membership#TeachingAssistant',
        ],
        preferred_presentation: 'iframe',
        iframe: { width: 800, height: 600 },
        'https://canvas.instructure.com/lti/visibility': 'admins',
      },
    ] satisfies CanvasLtiMessageRegistration[];

    const secondaryOptions: CanvasDynamicRegistrationSecondaryOptions = {
      scope: [
        'https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly',
        ...dynRegScopes,
      ].join(' '),
      client_name: 'HelpMe',
      'https://purl.imsglobal.org/spec/lti-tool-configuration': {
        messages,
      },
      // CANVAS PROPERTIES
      'https://canvas.instructure.com/lti/privacy_level': 'public',
    };

    // @bhunt02/lti-typescript@0.1.7 marks resource NOT NULL but saves undefined
    // for resourceless Deep Linking launches; mark nullable before register()
    // so synchronize keeps it nullable on fresh and existing databases.
    const resourceColumn = getMetadataArgsStorage().columns.find(
      (column) =>
        column.target === ContextTokenModel &&
        column.propertyName === 'resource',
    );
    if (resourceColumn) {
      resourceColumn.options.nullable = true;
    }

    const provider = await register(
      variables.secret,
      {
        type: 'postgres',
        url: `postgres://${variables.user}:${variables.password}@${variables.host}:${variables.port}/${variables.db}`,
        synchronize: true,
        logging:
          this.configService.get<string>('NODE_ENV') !== 'production'
            ? ['error', 'warn']
            : !!process.env.TYPEORM_LOGGING,
      },
      {
        // LTI Configuration Options
        appUrl: '/',
        ...this.reservedRoutes,
        dynReg: {
          url: `${this.configService.get<string>('DOMAIN')}`,
          name: 'HelpMe',
          logo: `${this.configService.get<string>('DOMAIN')}/helpme_logo_medium.png`,
          description:
            'External UBC-affiliated application. This tool provides access to its course-specific chatbots.',
          redirectUris: this.redirectRoutes,
          customParameters: {
            canvas_course_id: '$Canvas.course.id',
          },
          autoActivate: true,
        },
        cookies: LtiService.cookieOptions,
        tokenMaxAge: 30,
        debug: !isProd(),
        cors: false,
        prefix: this.prefix,
      },
    );

    provider.onConnect(this.onConnectHandler.bind(this));

    // Runs only after the provider verifies a Deep Linking launch. Redirect
    // the verified launch to the picker; the picker's GET and selection POST
    // authorize via authorizeDeepLinking.
    provider.onDeepLinking(async (token, _, res, next) => {
      try {
        await this.ltiService.getLaunchIntegration(token);
        return await provider.redirect(res, '/lti/deep-link');
      } catch (err) {
        if (err instanceof HttpException) {
          return res.status(err.getStatus()).send(err.getResponse());
        }
        if (next) {
          return next(err);
        }
        return res.status(500).send({
          status: 500,
          error: 'Internal Server Error',
          details: { message: 'Internal Server Error' },
        });
      }
    });

    provider.onDynamicRegistration(
      async (req: ExpressRequest, res: ExpressResponse) => {
        try {
          if (!req.query.openid_configuration) {
            return res.status(400).send({
              status: 400,
              error: 'Bad Request',
              details: {
                message: 'Missing parameter: "openid_configuration".',
              },
            });
          }

          const message = await provider.DynamicRegistration.register(
            req.query.openid_configuration as string,
            req.query.registration_token as string,
            secondaryOptions,
          );
          res.setHeader('Content-type', 'text/html');
          return res.send(message);
        } catch (err) {
          if (err.message === 'PLATFORM_ALREADY_REGISTERED') {
            // lti-typescript checks for duplicates after Canvas accepts the request.
            // Reinstall App returns the existing client ID: finish the dialog
            // without replacing the saved platform, signing keys, or mappings.
            return res
              .type('html')
              .send(
                '<script>(window.opener || window.parent).postMessage({subject:"org.imsglobal.lti.close"}, "*");</script>',
              );
          }
          return res.status(500).send({
            status: 500,
            error: 'Internal Server Error',
            details: { message: err.message },
          });
        }
      },
    );

    provider.whitelist = [
      {
        route: /\/platform.*/,
        method: 'ALL',
      },
      {
        route: /\/auth.*/,
        method: 'ALL',
      },
      {
        route: /^\/embeddable-question(?:\/|$)/,
        method: 'ALL',
      },
      {
        route: /^\/embeddable\/autograder(?:\/|$)/,
        method: 'ALL',
      },
      `/static`,
    ];

    const deployResult = await provider.deploy({
      serverless: true,
    });

    if (!deployResult) {
      throw new Error('Failed to initialize LTI middleware');
    }

    const platforms = await Database.find(PlatformModel);
    for (const platformModel of platforms.filter(
      (c) => c.dynamicallyRegistered && c.registrationEndpoint,
    )) {
      try {
        const platform = await provider.getPlatformById(platformModel.kid);
        if (!platform) continue;
        const hasReadScope =
          platform.scopesSupported?.includes(dynRegScopes[0]) ||
          platform.scopesSupported?.includes(dynRegScopes[1]);
        const hasWriteScope = platform.scopesSupported?.includes(
          dynRegScopes[0],
        );
        if (hasReadScope) {
          const registration =
            await provider.DynamicRegistration.getRegistration(platform);
          if (hasWriteScope && registration != undefined) {
            await provider.DynamicRegistration.updateRegistration(
              platform,
              secondaryOptions,
            );
          }
        }
      } catch {
        // A failed remote lookup must not erase local signing keys or mappings.
        console.warn(
          `Could not refresh LTI registration ${platformModel.kid}; keeping the saved registration.`,
        );
      }
    }

    return provider;
  }

  private async onConnectHandler(
    token: IdToken,
    _: ExpressRequest,
    response: ExpressResponse,
    next: NextFunction,
  ) {
    try {
      const integration = await this.ltiService.getLaunchIntegration(token);

      // Question launches now use the same HelpMe identity/course resolution as
      // every other LTI launch. The controller separately validates the signed
      // question ID against the mapped course before issuing the app session.
      const { userId, courseId } = await LtiService.findMatchingUserAndCourse(
        token,
        integration.organizationId,
      );
      response.locals.userId = userId;
      response.locals.courseId = courseId;

      return next();
    } catch (err) {
      Debug.log(this, err);
      if (err instanceof HttpException) {
        return response.status(err.getStatus()).send(err.getResponse());
      } else {
        return response.status(500).send(err);
      }
    }
  }
}
