import type { ReactNode } from "react";
import Script from "next/script";

export const metadata = {
  title: "그룹웨어 메일함",
  description: "올린 eml 메일을 모아 보고 처리와 회신을 표시합니다.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <link rel="stylesheet" href="/css/styles.css" />
        {children}
        <Script src="/js/eml.js" strategy="beforeInteractive" />
        <Script src="/js/app.js" strategy="beforeInteractive" />
      </body>
    </html>
  );
}
