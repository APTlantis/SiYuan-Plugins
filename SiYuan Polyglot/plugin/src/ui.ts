export function button(label: string, action: () => void): HTMLButtonElement {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'b3-button b3-button--outline';
  control.textContent = label;
  control.addEventListener('click', event => {
    event.stopPropagation();
    action();
  });
  return control;
}

export async function exclusive<T>(key: string, action: () => Promise<T>): Promise<T> {
  if (!navigator.locks) throw new Error('SiYuan must open Polyglot in a context that supports workspace editing locks.');
  return navigator.locks.request(`siyuan-polyglot:${key}`, { ifAvailable: true }, async lock => {
    if (!lock) throw new Error('This Polyglot operation is already open or busy in another window.');
    return action();
  });
}
