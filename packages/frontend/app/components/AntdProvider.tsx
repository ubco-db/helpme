'use client'
import { StyleProvider } from '@ant-design/cssinjs'
import { App, ConfigProvider } from 'antd'
import type { ThemeConfig } from 'antd'
import type { FC, PropsWithChildren } from 'react'

import '@ant-design/v5-patch-for-react-19'

/* This wrapper is a fix to allow turbopack (next.js 15) to work with antd.
See https://github.com/ant-design/v5-patch-for-react-19/issues/27
and https://github.com/ant-design/ant-design/discussions/52505#discussioncomment-12184111


This is also where you can configure global antd stuff. See:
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
    <StyleProvider>
      <ConfigProvider theme={theme}>
        <App component={false} notification={{ placement: 'bottomRight' }}>
          {children}
        </App>
      </ConfigProvider>
    </StyleProvider>
  )
}

export default AntdProvider
