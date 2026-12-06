import('./app.mjs').catch(error => {
  console.error('Radar startup failed', error);
  const notice = document.createElement('p');
  notice.className = 'notice';
  notice.textContent = 'No se pudo iniciar el radar.';
  const retry = document.createElement('button');
  retry.textContent = 'Recargar el radar';
  retry.addEventListener('click', () => {
    const url = new URL(location.href);
    url.searchParams.set('reload', Date.now().toString(36));
    location.replace(url);
  });
  document.querySelector('#content').replaceChildren(notice, retry);
});
