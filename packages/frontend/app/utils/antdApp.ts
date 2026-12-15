'use client';

import {
  App,
  message as staticMessage,
  notification as staticNotification,
} from 'antd';

type AppApi = ReturnType<typeof App.useApp>;

// Fall back to antd's static API during SSR or before the binder renders.
// `notification`'s instance and static signatures match; `modal` does not, so
// this store intentionally covers only these two.
export let message: AppApi['message'] = staticMessage;
export let notification: AppApi['notification'] = staticNotification;

/**
 * Renders nothing; binds the context-aware antd APIs into the module exports.
 * Must be rendered inside <App>.
 */
export function AntdStaticApiBinder() {
  const api = App.useApp();
  // antd's documented "global scene" pattern: assign during render so children's
  // effect handlers already see the context-aware instances.
  message = api.message;
  notification = api.notification;
  return null;
}
