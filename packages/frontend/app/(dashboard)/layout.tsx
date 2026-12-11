'use client'

import type React from 'react'
import { useEffect, useState } from 'react'
import { UserInfoProvider } from '../contexts/userContext'
import type { User } from '@koh/common'
import { fetchUserDetails } from '@/app/api'
import Link from 'next/link'
import { Button, Spin } from 'antd'
import HeaderBar from '@/app/components/HeaderBar'
import { usePathname, useRouter } from 'next/navigation'
import type { LayoutProps } from '@/app/typings/types'
import StandardPageContainer from '../components/standardPageContainer'
import Image from 'next/image'
import ChatbotContextProvider from './course/[cid]/components/chatbot/ChatbotProvider'
import FooterBar from './components/FooterBar'
import { ToastAlertsContainer } from '../components/ToastAlertsContainer'
import { LogoutOutlined, ReloadOutlined } from '@ant-design/icons'
import VerifyEmailPage from '@/app/(auth)/verify/page'
import { AlertsProvider } from '@/app/contexts/AlertsContext'
import { UserRole } from '@/proxyType'
import ModalAlertsContainer from '../components/ModalAlertsContainer'

const Layout: React.FC<LayoutProps & { adminPage: boolean }> = ({
  children,
  adminPage,
}) => {
  const [profile, setProfile] = useState<User>()
  const [errorGettingUser, setErrorGettingUser] = useState<string | undefined>(
    undefined,
  )
  const pathname = usePathname()
  const router = useRouter()
  const URLSegments = pathname.split('/')

  useEffect(() => {
    fetchUserDetails(setProfile, setErrorGettingUser, router, pathname)
  }, [pathname, router])

  return errorGettingUser ? (
    <main className="mt-20 flex max-w-3xl flex-col content-center justify-center gap-3 p-2">
      <p>There was an error getting your user details: </p>
      <p>{errorGettingUser}</p>
      <Button
        type="primary"
        icon={<ReloadOutlined />}
        onClick={() => {
          window.location.reload()
        }}
      >
        Try again
      </Button>
      <Button
        icon={<LogoutOutlined />}
        onClick={() => {
          router.push(`/api/v1/logout?redirect=${pathname}`)
        }}
        danger
      >
        Log Out
      </Button>
    </main>
  ) : !profile ? (
    <main className="mt-20 flex content-center justify-center">
      <Spin size="large" className="text-nowrap" description="Loading User...">
        <div className="p-16" />
      </Spin>
    </main>
  ) : !profile.organization ? (
    <main className="mt-20 flex flex-col items-center justify-center gap-2">
      <p>
        It seems you do not have an organization! Please use a different account
        or contact an administrator.
      </p>
      <p>
        (You may also see this if another error is thrown, such as too many
        requests.)
      </p>
      <p>
        <Link
          className="text-xl text-blue-500"
          href={`/api/v1/logout?redirect=${pathname}`}
          prefetch={false}
        >
          Log Out
        </Link>
      </p>
    </main>
  ) : !profile.emailVerified ? (
    // should never happen since proxy.ts will redirect to /verify but just in case
    <VerifyEmailPage />
  ) : adminPage && profile.userRole !== UserRole.ADMIN ? (
    <main className="mt-20 flex flex-col items-center justify-center gap-2">
      <p>You do not have permission to view this page.</p>
      <p>
        <Link className="text-xl text-blue-500" href={`/courses`}>
          My Dashboard
        </Link>
      </p>
      <p>
        <Link
          className="text-xl text-blue-500"
          href={`/api/v1/logout?redirect=${pathname}`}
          prefetch={false}
        >
          Log Out
        </Link>
      </p>
    </main>
  ) : (
    <UserInfoProvider profile={profile}>
      <AlertsProvider>
        <header className={`border-b border-b-zinc-200 bg-white`}>
          <StandardPageContainer className="pl-0!">
            <Link href={'#skip-link-target'} className="skip-link">
              Skip to main content
            </Link>
            <HeaderBar />
          </StandardPageContainer>
        </header>
        {/* This flex grow is needed so that the scroll bar doesn't show up on every page */}
        <main className="flex grow flex-col">
          <ChatbotContextProvider>
            {pathname === '/courses' && (
              <Image
                src={`/api/v1/organization/${profile.organization.orgId}/get_banner`}
                alt="Organization Banner"
                className="h-[15vh] w-full object-cover object-center md:h-[20vh]"
                width={100}
                height={100}
                // This banner is the largest above-the-fold image on /courses.
                loading="eager"
              />
            )}
            {/* On certain pages (like pages with big tables), we want to let the width take up the whole page */}
            {URLSegments[4] === 'edit_questions' ||
            URLSegments[4] === 'chatbot_questions' ? (
              <div className="p-1">{children}</div>
            ) : (
              <StandardPageContainer className="grow">
                {children}
              </StandardPageContainer>
            )}
            <ModalAlertsContainer />
            <ToastAlertsContainer />
          </ChatbotContextProvider>
        </main>
        <FooterBar />
      </AlertsProvider>
    </UserInfoProvider>
  )
}

export default Layout
