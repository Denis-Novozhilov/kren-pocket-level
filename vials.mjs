import { LIMIT, clamp } from './geometry.mjs';

export function createVials(container) {
  const tubes = [...container.querySelectorAll('[data-axis]')].map(element => ({
    axis: element.dataset.axis,
    element,
    travel: element.querySelector('.travel'),
  }));

  function update(mode, portrait, reading) {
    container.hidden = mode === 'plane';
    if (container.hidden) return;
    const layout = (mode === 'edge' ? 'single-' : 'pair-') + (portrait ? 'vertical' : 'horizontal');
    if (container.dataset.layout !== layout) container.dataset.layout = layout;
    container.classList.toggle('measuring', Boolean(reading));
    for (const { axis, element } of tubes) {
      element.hidden = mode === 'edge' && axis !== (portrait ? 'y' : 'x');
      if (element.hidden) continue;
      const degrees = reading ? (mode === 'edge' ? reading.tilt : reading[axis]) : 0;
      const percent = 50 + 50 * clamp(degrees / LIMIT, -1, 1);
      element.style.setProperty('--position', percent.toFixed(2) + '%');
    }
  }

  // Retain the selected tube until pointer-up, even if the finger crosses the other tube.
  function position(event, pinnedAxis) {
    let closest = Infinity, best = null;
    for (const { axis, element, travel } of tubes) {
      if (element.hidden || (pinnedAxis && pinnedAxis !== axis)) continue;
      const box = travel.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const dx = Math.max(box.left - event.clientX, 0, event.clientX - box.right);
      const dy = Math.max(box.top - event.clientY, 0, event.clientY - box.bottom);
      const distance = Math.hypot(dx, dy);
      if (distance >= closest) continue;
      const fraction = axis === 'x' ? (event.clientX - box.left) / box.width : (box.bottom - event.clientY) / box.height;
      best = { axis, [axis]: LIMIT * (2 * clamp(fraction, 0, 1) - 1) };
      closest = distance;
    }
    return best;
  }
  return { update, position };
}
