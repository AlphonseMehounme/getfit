// P4-05b: full page loads, not client navigations. Offline, the service worker answers a page load from its copies
// (the precached device page, pages already visited), where a client navigation would need the server.

export const openPage = (href: string) => window.location.assign(href);
export const replacePage = (href: string) => window.location.replace(href);
