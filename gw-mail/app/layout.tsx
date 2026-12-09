import type { ReactNode } from "react";
import Script from "next/script";
import "../public/css/styles.css";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "그룹웨어 메일함",
  description: "올린 eml 메일을 모아 보고 처리와 회신을 표시합니다.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        {children}
        <Script src="/js/eml.js?v=3" strategy="afterInteractive" />
        <Script src="/js/app.js?v=3" strategy="afterInteractive" />
      </body>
    </html>
  );
}
