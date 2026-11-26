type StartParamRoute = {
  pattern: RegExp;
  destination: (match: RegExpExecArray) => string;
};

const START_PARAM_ROUTES: StartParamRoute[] = [
  { pattern: /^admin_ticket_(\d+)$/, destination: (match) => `/admin/tickets/${match[1]}` },
  { pattern: /^renew_(\d+)$/, destination: (match) => `/subscriptions/${match[1]}/renew` },
  { pattern: /^subscriptions$/, destination: () => '/subscription/purchase' },
  { pattern: /^trial$/, destination: () => '/' },
];

export function getStartParamRoute(startParam: string | undefined): string | null {
  if (!startParam) return null;

  for (const { pattern, destination } of START_PARAM_ROUTES) {
    const match = pattern.exec(startParam);
    if (match) return destination(match);
  }

  return null;
}
