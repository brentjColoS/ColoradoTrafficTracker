(() => {
  const experimentalDashboard = /^\/dashboard-experimental\/(?:index\.html)?$/.test(location.pathname);
  if (!experimentalDashboard) return;

  const loaderUrl = new URL(document.currentScript.src);
  const asset = filename => {
    const url = new URL(filename, loaderUrl);
    url.search = loaderUrl.search;
    return url.href;
  };
  const preload = document.createElement('link');
  preload.rel = 'preload';
  preload.as = 'script';
  preload.href = asset('dashboard-holidays.js');
  preload.fetchPriority = 'low';
  document.head.append(preload);

  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = asset('dashboard-holidays.css');
  stylesheet.fetchPriority = 'low';
  stylesheet.addEventListener('load', () => {
    // Give the dashboard a paint opportunity before mounting decoration.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const script = document.createElement('script');
      script.src = preload.href;
      script.fetchPriority = 'low';
      document.head.append(script);
    }));
  }, { once: true });
  document.head.append(stylesheet);
})();
