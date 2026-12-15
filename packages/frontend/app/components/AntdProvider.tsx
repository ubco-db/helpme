'use client'
import { StyleProvider } from '@ant-design/cssinjs'
import { App, ConfigProvider } from 'antd'
import type { ThemeConfig } from 'antd'
import type { FC, PropsWithChildren } from 'react'

import { AntdStaticApiBinder } from '@/app/utils/antdApp'

/* This wrapper configures antd for the App Router (including Turbopack) and
makes the context-aware message/notification instances available outside
components. See:
- https://ant.design/components/app
- https://ant.design/components/config-provider
- https://ant.design/docs/react/customize-theme
*/
const theme: ThemeConfig = {
  hashed: false,
  components: {
    Button: {
      colorPrimary: '#3684c6', // helpme blue
      algorithm: true,
    },
  },
}

/*
Static functions (message.*, notification.*, Modal.confirm) render into their own
React root, so they cannot see the <ConfigProvider> below. `holderRender` gives
antd a supported way to wrap that root with the app's context/theme.

It also stops antd from logging its "Static function can not consume context"
dev warning: antd only emits that warning when no holderRender is configured.
*/
ConfigProvider.config({
  holderRender: (children) => (
    <ConfigProvider theme={theme}>{children}</ConfigProvider>
  ),
})

const AntdProvider: FC<PropsWithChildren> = ({ children }) => {
  return (
    // `layer` wraps antd's runtime CSS in `@layer antd`. Without it antd's
    // unlayered styles outrank Tailwind v4's layered utilities (`.hidden`,
    // `rounded-*`, ...) regardless of specificity.
    <StyleProvider layer>
      <ConfigProvider theme={theme}>
        {/* antd 6 needs a real DOM node for CSS variables, so keep the default
            div and make it layout-neutral instead of `component={false}`. */}
        <App
          style={{ display: 'contents' }}
          notification={{ placement: 'bottomRight' }}
        >
          <AntdStaticApiBinder />
          {children}
        </App>
      </ConfigProvider>
    </StyleProvider>
  )
}

export default AntdProvider
