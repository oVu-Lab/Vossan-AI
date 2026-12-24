let welcomeCssPromise: Promise<void> | null = null;

function markFailed(): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-wx-css', 'failed');
  }
}

export function ensureWelcomeStylesheet(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  const existing = document.querySelector<HTMLLinkElement>('link[data-route-css="welcome"]');
  if (existing?.sheet) return Promise.resolve();
  if (welcomeCssPromise) return welcomeCssPromise;

  const metaHref = document.querySelector<HTMLMetaElement>('meta[name="wx-route-css"]')?.content?.trim();
  if (!metaHref && !existing) {
    if (import.meta.env?.DEV) {
      welcomeCssPromise = import('./welcome.css').then(
        () => undefined,
        () => {
          markFailed();
        },
      );
      return welcomeCssPromise;
    }
    markFailed();
    return Promise.resolve();
  }

  welcomeCssPromise = new Promise<void>((resolve) => {
    const link = existing ?? document.createElement('link');
    let settled = false;
    const done = (failed: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      link.removeEventListener('load', onLoad);
      link.removeEventListener('error', onError);
      if (failed) markFailed();
      resolve();
    };
    const onLoad = () => done(false);
    const onError = () => done(true);
    const timer = window.setTimeout(() => done(!link.sheet), 3000);

    if (link.sheet) {
      done(false);
      return;
    }
    link.addEventListener('load', onLoad);
    link.addEventListener('error', onError);
    if (!existing && metaHref) {
      link.rel = 'stylesheet';
      link.href = metaHref;
      link.setAttribute('data-route-css', 'welcome');
      document.head.appendChild(link);
    }
  });

  return welcomeCssPromise;
}
