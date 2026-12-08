import type { AppProps } from "next/app";
import Script from "next/script";

export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
      <Script src="/js/eml.js" strategy="beforeInteractive" />
      <Script src="/js/app.js" strategy="beforeInteractive" />
      <Component {...pageProps} />
    </>
  );
}
