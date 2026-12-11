import { Suspense } from "react";

import { AssistantWelcome } from "@/components/global/assistant/AssistantWelcome";
import { AssistantWidget } from "@/components/global/assistant/AssistantWidget";
import ErrorBoundary from "@/components/global/feedback/ErrorBoundary";
import { ModalProviderHome } from "@/providers/home/ModalProviderHome";
import { ThemeProvider } from "@/providers/global/ThemeProvider";
import { Toaster } from "sonner";

import ToastNotification from "@/components/home/HomeToastNotification";
import ConditionalMainWrapper from "@/components/home/ConditionalMainWrapper";
import DynamicMainContent from "@/components/home/DynamicMainContent";
import HomeNavbar from "@/components/home/HomeNavbar";
import HomeSidebar from "@/components/home/HomeSidebar";
import NavbarSkeleton from "@/components/home/NavbarSkeleton";
import SidebarSkeleton from "@/components/home/SidebarSkeleton";
import type { HomeLayoutProps } from "@/types/home/home";

export default function HomeLayout({ children }: HomeLayoutProps) {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ModalProviderHome />
        <Suspense fallback={null}>
          <ToastNotification />
        </Suspense>
        <Toaster
          richColors
          position="top-right"
          toastOptions={{
            className: "dark:bg-gray-800 dark:text-white",
          }}
        />
        <div className="background-light850_dark100 flex min-h-screen flex-col overflow-hidden">
          <ErrorBoundary
            fallback={
              <div className="p-4 text-center">
                Navigation failed to load
              </div>
            }
          >
            <Suspense fallback={<NavbarSkeleton />}>
              <HomeNavbar />
            </Suspense>
          </ErrorBoundary>
          <div className="flex flex-1 overflow-hidden">
            <ErrorBoundary
              fallback={
                <div className="w-16 bg-gray-100 dark:bg-gray-800 flex-shrink-0" />
              }
            >
              <Suspense fallback={<SidebarSkeleton />}>
                <HomeSidebar />
              </Suspense>
            </ErrorBoundary>
            <DynamicMainContent>
              <ConditionalMainWrapper>{children}</ConditionalMainWrapper>
            </DynamicMainContent>
          </div>
        </div>
        <Suspense fallback={null}>
          <AssistantWidget />
        </Suspense>
        <AssistantWelcome />
      </ThemeProvider>
    </ErrorBoundary>
  );
}
