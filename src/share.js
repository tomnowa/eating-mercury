// Share button: the phone's own share menu where there is one, otherwise copy the link.
export function shareButton(button, details) {
  const label = button.querySelector('span');
  const usual = label.textContent;
  let timer;
  const say = (text) => {
    label.textContent = text;
    button.classList.add('said');
    clearTimeout(timer);
    timer = setTimeout(() => {
      label.textContent = usual;
      button.classList.remove('said');
    }, 2200);
  };
  button.addEventListener('click', async () => {
    const { title, url } = details();
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return; // closed the menu
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      say('Link copied');
    } catch {
      window.prompt('Copy this link', url);
    }
  });
}
