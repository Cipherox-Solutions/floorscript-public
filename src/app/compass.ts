/**
 * A small compass in a corner of the drawing: plan north is up; in 3D it turns with the camera.
 * `heading` is where the view looks, in radians clockwise from north.
 */
const LETTERS = ['N', 'E', 'S', 'W'] as const;
const SIZE = 64, CENTRE = SIZE / 2, REACH = 22;

export function compass(element: SVGSVGElement): { face(heading: number): void } {
  element.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
  element.innerHTML = `<circle class="compass-dial" cx="${CENTRE}" cy="${CENTRE}" r="${CENTRE - 1}"/>
    <g class="compass-needle"><path class="compass-north" d="M${CENTRE} 16 L${CENTRE + 5} ${CENTRE} L${CENTRE - 5} ${CENTRE} Z"/><path class="compass-south" d="M${CENTRE} ${SIZE - 16} L${CENTRE + 5} ${CENTRE} L${CENTRE - 5} ${CENTRE} Z"/></g>
    ${LETTERS.map(letter => `<text data-letter="${letter}">${letter}</text>`).join('')}`;
  const needle = element.querySelector('.compass-needle'), letters = [...element.querySelectorAll('text')];
  let shown: number | null = null;
  const face = (heading: number): void => {
    const degrees = Math.round(-heading * 180 / Math.PI);
    if (degrees === shown) return;
    shown = degrees;
    needle?.setAttribute('transform', `rotate(${degrees} ${CENTRE} ${CENTRE})`);
    // The letters go round the dial and stay upright.
    letters.forEach((letter, i) => {
      const angle = i * Math.PI / 2 - heading;
      letter.setAttribute('x', (CENTRE + REACH * Math.sin(angle)).toFixed(1));
      letter.setAttribute('y', (CENTRE - REACH * Math.cos(angle)).toFixed(1));
    });
    element.setAttribute('aria-label', heading ? `Compass: looking ${Math.round((heading * 180 / Math.PI + 360) % 360)}° from north` : 'Compass: north is up');
  };
  face(0);
  return { face };
}
