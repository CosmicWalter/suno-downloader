const msg = key => chrome.i18n.getMessage(key);

document.documentElement.lang = chrome.i18n.getUILanguage();
for (const item of document.querySelectorAll('[data-i18n]')) item.textContent = msg(item.dataset.i18n);
for (const image of document.querySelectorAll('[data-aria]')) image.alt = msg(image.dataset.aria);
document.getElementById('version').textContent = 'v' + chrome.runtime.getManifest().version;

document.querySelector('.support details').addEventListener('toggle', event => {
  if (!event.target.open) return;
  for (const image of event.target.querySelectorAll('img[data-src]')) {
    image.src = image.dataset.src;
    delete image.dataset.src;
  }
});
