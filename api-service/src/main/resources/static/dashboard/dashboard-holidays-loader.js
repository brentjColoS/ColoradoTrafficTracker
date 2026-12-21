(() => {
  if (!/^\/dashboard(?:-experimental)?\/(?:index\.html)?$/.test(location.pathname)) return;

  const loaderUrl = new URL(document.currentScript.src);
  const asset = filename => {
    const url = new URL(filename, loaderUrl);
    url.search = loaderUrl.search;
    return url.href;
  };
  const preload = document.createElement('link');
  preload.rel = 'modulepreload';
  preload.href = asset('dashboard-holidays.js');
  preload.fetchPriority = 'low';
  document.head.append(preload);

  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = asset('dashboard-holidays.css');
  stylesheet.fetchPriority = 'low';
  function discardDecoration() {
    stylesheet.remove();
    preload.remove();
  }
  stylesheet.addEventListener('error', discardDecoration, { once: true });
  stylesheet.addEventListener('load', () => {
    // Give the dashboard a paint opportunity before mounting decoration.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      import(preload.href).catch(discardDecoration);
    }));
  }, { once: true });
  document.head.append(stylesheet);
})();
