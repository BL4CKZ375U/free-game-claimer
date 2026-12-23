// Prime Gaming and Fab render their offers client-side: a claim tab scans them.

export function discoverPrime() {
  return { items: [], scan: { url: 'https://luna.amazon.com/claims/home', mode: 'scan' } };
}

export function discoverFab() {
  return { items: [], scan: { url: 'https://www.fab.com/limited-time-free', mode: 'scan' } };
}
