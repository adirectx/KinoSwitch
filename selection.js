function sourceStatus(entry) {
  if (!entry || !Number.isFinite(entry.at) || Date.now() - entry.at > 20 * 60 * 1000)
    return 'unknown';
  if (entry.state === 'ok' || entry.state === 'redirect') return 'available';
  if (entry.state === 'restricted' ||
      (entry.state === 'http' && [404, 410].includes(entry.code))) return 'unavailable';
  return 'unknown';
}

function selectSource(sites, mode, health, matchingPath = true) {
  if (mode === 'manual' || !matchingPath) return sites[0];
  const entry = site => health?.[site.url];
  const available = sites.filter(site => sourceStatus(entry(site)) === 'available');
  // Compare timings only for completed requests. A redirect probe may include a failed attempt.
  const completed = available.filter(site => entry(site).state === 'ok' && Number.isFinite(entry(site).ms));
  completed.sort((a,b) => entry(a).ms - entry(b).ms);
  return completed[0] || available[0] || sites.find(site => sourceStatus(entry(site)) === 'unknown') || sites[0];
}
