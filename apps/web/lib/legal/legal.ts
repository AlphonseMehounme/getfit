// D85 · the facts the privacy policy and the terms are built on, filled in and approved by AL. They are not translated,
// so they live here, versioned, rather than in the message catalogues. Change `updatedOn` whenever a text changes.

export const LEGAL = {
  /** The data controller and publisher (GDPR art. 13, LCEN art. 6). */
  controller: {
    name: 'Alex The Great Inc',
    email: 'privacy@usegetfit.xyz',
  },
  /** The publication director, a person (LCEN art. 6). */
  director: 'Alphonse Mehounme',
  /** The host, named in the legal notice (LCEN art. 6). */
  host: {
    name: 'Vercel Inc.',
    address: '440 N Barranca Ave #4133, Covina, CA 91723, USA',
  },
  /** D106: the minimum age, stated in the terms. */
  minimumAge: 15,
  /** The date both texts were last changed (ISO). */
  updatedOn: '2026-12-04',
} as const;

/** The values every legal text can use. */
export function legalValues() {
  return {
    name: LEGAL.controller.name,
    email: LEGAL.controller.email,
    director: LEGAL.director,
    hostName: LEGAL.host.name,
    hostAddress: LEGAL.host.address,
    age: LEGAL.minimumAge,
  };
}
