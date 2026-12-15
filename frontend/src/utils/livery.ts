export const liveries = [
  { name: '熔岩白', paint: '#f2ede0', accent: '#ff6025' },
  { name: '极光黑', paint: '#435262', accent: '#37f9d0' },
  { name: '星云紫', paint: '#a298ee', accent: '#ee86ff' },
];

let current = 0;
try {
  const saved = Number(localStorage.getItem('snake_livery'));
  if (liveries[saved]) current = saved;
} catch {
  /* The selection still works in memory. */
}

export const getLivery = () => liveries[current];

export function chooseLivery(index: number) {
  current = (index + liveries.length) % liveries.length;
  try {
    localStorage.setItem('snake_livery', String(current));
  } catch {
    /* private mode */
  }
  return getLivery();
}
