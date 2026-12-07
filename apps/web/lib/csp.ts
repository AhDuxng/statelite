export function nodeOriginList(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter((origin) => origin.startsWith('https://') || origin.startsWith('http://'));
}

export function buildCsp(nodeOrigins: string[], isDev: boolean): string {
  const wsOrigins = nodeOrigins.map((origin) => origin.replace(/^http/, 'ws'));
  const connect = ["'self'", ...nodeOrigins, ...wsOrigins];
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connect.join(' ')}${isDev ? ' ws: http:' : ''}`,
    `media-src 'self' blob: ${nodeOrigins.join(' ')}`.trim(),
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  return directives.join('; ');
}
