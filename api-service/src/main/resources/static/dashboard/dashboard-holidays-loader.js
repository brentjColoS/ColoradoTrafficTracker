(() => {
  const experimentalDashboard = /^\/dashboard-experimental\/(?:index\.html)?$/.test(location.pathname);
  if (!experimentalDashboard || new URLSearchParams(location.search).get('holidays') !== '1') return;

  const loaderUrl = new URL(document.currentScript.src);
  const asset = filename => {
    const url = new URL(filename, loaderUrl);
    url.search = loaderUrl.search;
    return url.href;
  };
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = asset('dashboard-holidays.css');
  stylesheet.addEventListener('load', () => {
    const script = document.createElement('script');
    script.src = asset('dashboard-holidays.js');
    document.head.append(script);
  }, {once: true});
  document.head.append(stylesheet);
})();
